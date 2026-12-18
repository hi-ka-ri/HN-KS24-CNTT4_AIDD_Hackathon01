package com.laundrygo.service;

import com.laundrygo.dto.CreateOrderRequest;
import com.laundrygo.dto.CustomerReportRow;
import com.laundrygo.dto.PickupOrderRequest;
import com.laundrygo.exception.ApiException;
import com.laundrygo.model.Customer;
import com.laundrygo.model.LaundryOrder;
import com.laundrygo.model.OrderStatus;
import com.laundrygo.model.PaymentMethod;
import com.laundrygo.model.RescheduleLog;
import com.laundrygo.model.ServiceCode;
import com.laundrygo.model.ServiceType;
import com.laundrygo.repository.CustomerRepository;
import com.laundrygo.repository.LaundryOrderRepository;
import com.laundrygo.repository.RescheduleLogRepository;
import com.laundrygo.repository.ServiceTypeRepository;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class OrderService {
  public static final int MIN_WEIGHT_KG = 1;
  public static final int MAX_WEIGHT_KG = 20;
  public static final int FREE_PICKUP_DAYS = 2;
  public static final int MAX_RESCHEDULE_COUNT = 2;
  public static final int MAX_MOVED_DAYS = 5;
  public static final int FIRST_DAY_HOLDING_FEE = 6000;
  public static final int ADDITIONAL_DAY_HOLDING_FEE = 9000;
  public static final int POINTS_VND_UNIT = 10000;
  public static final int PARTIAL_LOSS_COMPENSATION_MULTIPLIER = 2;

  private final LaundryOrderRepository orderRepository;
  private final CustomerRepository customerRepository;
  private final ServiceTypeRepository serviceTypeRepository;
  private final RescheduleLogRepository rescheduleLogRepository;
  private final String configuredToday;

  public OrderService(
      LaundryOrderRepository orderRepository,
      CustomerRepository customerRepository,
      ServiceTypeRepository serviceTypeRepository,
      RescheduleLogRepository rescheduleLogRepository,
      @Value("${laundrygo.today:2026-12-22}") String configuredToday) {
    this.orderRepository = orderRepository;
    this.customerRepository = customerRepository;
    this.serviceTypeRepository = serviceTypeRepository;
    this.rescheduleLogRepository = rescheduleLogRepository;
    this.configuredToday = configuredToday;
  }

  public int calculateHoldingFee(int days) {
    if (days <= 0) {
      return 0;
    }
    return FIRST_DAY_HOLDING_FEE + (days - 1) * ADDITIONAL_DAY_HOLDING_FEE;
  }

  public LocalDate getToday() {
    return LocalDate.parse(configuredToday);
  }

  public LocalDate parseStrictDate(String rawDate, String fieldName) {
    if (rawDate == null || !rawDate.matches("^\\d{4}-\\d{2}-\\d{2}$")) {
      throw new ApiException(HttpStatus.BAD_REQUEST, fieldName + " must be a valid YYYY-MM-DD date");
    }
    try {
      return LocalDate.parse(rawDate);
    } catch (DateTimeParseException ex) {
      throw new ApiException(HttpStatus.BAD_REQUEST, fieldName + " is not a valid calendar date");
    }
  }

  public List<ServiceType> listServiceTypes() {
    return serviceTypeRepository.findAllByOrderByIdAsc();
  }

  public List<Customer> listCustomers() {
    return customerRepository.findAllByOrderByIdAsc();
  }

  public List<LaundryOrder> listOrders(String statusFilter, String serviceTypeFilter, String washDateFilter) {
    OrderStatus targetStatus = null;
    if (statusFilter != null && !statusFilter.isEmpty()) {
      try {
        targetStatus = OrderStatus.valueOf(statusFilter);
      } catch (IllegalArgumentException ex) {
        throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid status filter");
      }
    }

    ServiceCode targetServiceCode = null;
    if (serviceTypeFilter != null && !serviceTypeFilter.isEmpty()) {
      try {
        targetServiceCode = ServiceCode.valueOf(serviceTypeFilter);
      } catch (IllegalArgumentException ex) {
        throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid serviceType filter");
      }
    }

    LocalDate targetDate = null;
    if (washDateFilter != null && !washDateFilter.isEmpty()) {
      targetDate = parseStrictDate(washDateFilter, "washDate");
    }

    List<LaundryOrder> orders = orderRepository.findAllByOrderByIdAsc();
    if (targetStatus != null) {
      final OrderStatus finalStatus = targetStatus;
      orders = orders.stream().filter(o -> o.getStatus() == finalStatus).toList();
    }
    if (targetServiceCode != null) {
      final ServiceCode finalServiceCode = targetServiceCode;
      orders = orders.stream().filter(o -> o.getServiceType().getCode() == finalServiceCode).toList();
    }
    if (targetDate != null) {
      final LocalDate finalDate = targetDate;
      orders = orders.stream().filter(o -> o.getWashDate().equals(finalDate)).toList();
    }
    return orders;
  }

  protected LaundryOrder findOrder(Long orderId) {
    return orderRepository.findById(orderId)
        .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Order not found"));
  }

  public Map<String, Object> getOrderDetail(Long orderId) {
    LaundryOrder order = findOrder(orderId);
    List<RescheduleLog> history = rescheduleLogRepository.findByOrderIdOrderByIdAsc(orderId);
    return Map.of("order", order, "history", history);
  }

  public List<RescheduleLog> getRescheduleHistory(Long orderId) {
    findOrder(orderId);
    return rescheduleLogRepository.findByOrderIdOrderByIdAsc(orderId);
  }

  /** Kilograms already booked for one service type on one wash day. CANCELLED orders do not use machines. */
  private int bookedKg(Long serviceTypeId, LocalDate washDate, Long ignoredOrderId) {
    return orderRepository.findByServiceTypeIdAndWashDateAndStatusNot(serviceTypeId, washDate, OrderStatus.CANCELLED)
        .stream()
        .filter(other -> !other.getId().equals(ignoredOrderId))
        .mapToInt(LaundryOrder::getWeightKg)
        .sum();
  }

  private boolean exceedsCapacity(ServiceType serviceType, LocalDate washDate, int weightKg, Long ignoredOrderId) {
    return bookedKg(serviceType.getId(), washDate, ignoredOrderId) + weightKg > serviceType.getDailyCapacityKg();
  }

  public LaundryOrder createOrder(CreateOrderRequest request) {
    if (request == null || request.getCustomerId() == null) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "customerId is required");
    }
    ServiceCode code;
    try {
      code = ServiceCode.valueOf(String.valueOf(request.getServiceType()));
    } catch (IllegalArgumentException ex) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "serviceType must be WASH_FOLD, DRY_CLEAN or BEDDING");
    }
    Integer weightKg = request.getWeightKg();
    if (weightKg == null || weightKg < MIN_WEIGHT_KG || weightKg > MAX_WEIGHT_KG) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "weightKg must be a whole number from 1 to 20");
    }
    LocalDate washDate = parseStrictDate(request.getWashDate(), "washDate");
    if (washDate.isBefore(getToday())) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "washDate cannot be in the past");
    }
    Customer customer = customerRepository.findById(request.getCustomerId())
        .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Customer not found"));
    ServiceType serviceType = serviceTypeRepository.findByCode(code)
        .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Service type not found"));
    if (exceedsCapacity(serviceType, washDate, weightKg, -1L)) {
      throw new ApiException(HttpStatus.CONFLICT, "Daily machine capacity of this service is full on that day");
    }

    LaundryOrder order = new LaundryOrder();
    order.setCustomer(customer);
    order.setServiceType(serviceType);
    order.setWeightKg(weightKg);
    order.setWashDate(washDate);
    order.setWashFee(weightKg * serviceType.getPricePerKg());
    order.setStatus(OrderStatus.RECEIVED);
    return orderRepository.save(order);
  }

  public LaundryOrder markReady(Long orderId) {
    LaundryOrder order = findOrder(orderId);
    if (order.getStatus() != OrderStatus.RECEIVED) {
      throw new ApiException(HttpStatus.CONFLICT, "Only RECEIVED orders can be marked ready");
    }
    LocalDate today = getToday();
    if (order.getWashDate().isAfter(today)) {
      throw new ApiException(HttpStatus.CONFLICT, "Order cannot be marked ready before its wash date");
    }
    order.setStatus(OrderStatus.READY);
    order.setPickupDeadline(today.plusDays(FREE_PICKUP_DAYS));
    return orderRepository.save(order);
  }

  @Transactional
  public Map<String, Object> rescheduleOrder(Long orderId, String rawNewWashDate) {
    LaundryOrder order = findOrder(orderId);
    if (order.getStatus() != OrderStatus.RECEIVED) {
      throw new ApiException(HttpStatus.CONFLICT, "Only RECEIVED orders can be rescheduled");
    }

    LocalDate newWashDate = parseStrictDate(rawNewWashDate, "newWashDate");
    LocalDate oldWashDate = order.getWashDate();
    if (!newWashDate.isAfter(oldWashDate)) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "newWashDate must be after the current washDate");
    }
    int movedDays = (int) ChronoUnit.DAYS.between(oldWashDate, newWashDate);
    if (movedDays > MAX_MOVED_DAYS) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "One reschedule moves the wash date by at most 5 days");
    }

    LocalDate today = getToday();
    if (!oldWashDate.isAfter(today)) {
      throw new ApiException(HttpStatus.CONFLICT, "Order wash date is today or has passed and cannot be rescheduled");
    }
    if (order.getRescheduleCount() >= MAX_RESCHEDULE_COUNT) {
      throw new ApiException(HttpStatus.CONFLICT, "Maximum reschedule limit (2) reached");
    }
    if (exceedsCapacity(order.getServiceType(), newWashDate, order.getWeightKg(), order.getId())) {
      throw new ApiException(HttpStatus.CONFLICT, "Daily machine capacity of this service is full on the new day");
    }

    int fee = calculateHoldingFee(movedDays);
    order.setWashDate(newWashDate);
    order.setRescheduleCount(order.getRescheduleCount() + 1);
    order.setRescheduleFee(order.getRescheduleFee() + fee);
    LaundryOrder saved = orderRepository.save(order);

    RescheduleLog log = new RescheduleLog();
    log.setOrderId(orderId);
    log.setOldWashDate(oldWashDate);
    log.setNewWashDate(newWashDate);
    log.setMovedDays(movedDays);
    log.setFee(fee);
    log.setRescheduledDate(today);
    rescheduleLogRepository.save(log);

    List<RescheduleLog> history = rescheduleLogRepository.findByOrderIdOrderByIdAsc(orderId);
    return Map.of("order", saved, "fee", fee, "history", history);
  }

  @Transactional
  public LaundryOrder pickupOrder(Long orderId, PickupOrderRequest request) {
    LaundryOrder order = findOrder(orderId);
    if (order.getStatus() != OrderStatus.READY) {
      throw new ApiException(HttpStatus.CONFLICT, "Only READY orders can be picked up");
    }

    if (request == null || request.getPaymentMethod() == null || request.getPaymentMethod().isBlank()) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "paymentMethod is required and must be CASH or CARD");
    }
    PaymentMethod paymentMethod;
    try {
      paymentMethod = PaymentMethod.valueOf(request.getPaymentMethod());
    } catch (IllegalArgumentException ex) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "paymentMethod must be CASH or CARD");
    }

    int lostWeightKg = request.getLostWeightKg() != null ? request.getLostWeightKg() : 0;
    if (lostWeightKg < 0 || lostWeightKg >= order.getWeightKg()) {
      throw new ApiException(
          HttpStatus.BAD_REQUEST,
          "lostWeightKg must be between 0 and weightKg - 1 for partial loss");
    }

    LocalDate today = getToday();
    long rawLateDays = order.getPickupDeadline() != null
        ? ChronoUnit.DAYS.between(order.getPickupDeadline(), today)
        : 0;
    int lateDays = rawLateDays > 0 ? (int) rawLateDays : 0;

    int storageFee;
    int compensationAmount;
    int pointsEarned;
    if (lostWeightKg > 0) {
      storageFee = 0;
      compensationAmount = lostWeightKg
          * order.getServiceType().getPricePerKg()
          * PARTIAL_LOSS_COMPENSATION_MULTIPLIER;
      int deliveredWashFee = (order.getWeightKg() - lostWeightKg) * order.getServiceType().getPricePerKg();
      pointsEarned = (lateDays == 0) ? (deliveredWashFee / POINTS_VND_UNIT) : 0;
    } else {
      int rawStorageFee = calculateHoldingFee(lateDays);
      storageFee = Math.min(rawStorageFee, order.getWashFee());
      compensationAmount = 0;
      pointsEarned = (lateDays == 0) ? (order.getWashFee() / POINTS_VND_UNIT) : 0;
    }

    if (pointsEarned > 0) {
      Customer customer = order.getCustomer();
      customer.setPoints(customer.getPoints() + pointsEarned);
      customerRepository.save(customer);
    }

    order.setStorageFee(storageFee);
    order.setPointsEarned(pointsEarned);
    order.setPaymentMethod(paymentMethod);
    order.setLostWeightKg(lostWeightKg);
    order.setCompensationAmount(compensationAmount);
    String note = request.getLossNote() != null ? request.getLossNote().trim() : null;
    order.setLossNote(lostWeightKg > 0 && note != null && !note.isEmpty() ? note : null);
    order.setStatus(OrderStatus.PICKED_UP);
    order.setPickedUpDate(today);
    return orderRepository.save(order);
  }

  public Map<String, Object> getCustomerReport(String rawFrom, String rawTo) {
    LocalDate fromDate = parseStrictDate(rawFrom, "from");
    LocalDate toDate = parseStrictDate(rawTo, "to");
    if (fromDate.isAfter(toDate)) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "from must not be after to");
    }

    List<LaundryOrder> pickedUpOrders =
        orderRepository.findByStatusAndPickedUpDateBetweenOrderByIdAsc(OrderStatus.PICKED_UP, fromDate, toDate);

    Map<Long, CustomerReportRow> rowsByCustomer = new TreeMap<>();
    for (LaundryOrder order : pickedUpOrders) {
      Customer customer = order.getCustomer();
      CustomerReportRow row = rowsByCustomer.computeIfAbsent(
          customer.getId(),
          id -> new CustomerReportRow(id, customer.getName()));
      boolean isLate = order.getPickupDeadline() != null
          && order.getPickedUpDate() != null
          && order.getPickedUpDate().isAfter(order.getPickupDeadline());
      int orderTotal = order.getWashFee() + order.getRescheduleFee() + order.getStorageFee();
      row.addOrder(isLate, orderTotal);
    }

    return Map.of(
        "from", fromDate.toString(),
        "to", toDate.toString(),
        "customers", new ArrayList<>(rowsByCustomer.values()));
  }
}
