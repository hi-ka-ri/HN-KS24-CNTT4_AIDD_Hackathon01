import { useEffect, useMemo, useState } from "react";
import {
  createOrder,
  fetchCustomerReport,
  fetchCustomers,
  fetchHealth,
  fetchOrderDetail,
  fetchOrders,
  fetchServiceTypes,
  markOrderReady,
  pickupOrder,
  rescheduleOrder,
} from "./api/ordersApi";

const INITIAL_FORM = {
  customerId: "1",
  serviceType: "WASH_FOLD",
  weightKg: "3",
  washDate: "2026-12-28",
};

const STATUS_LABELS = {
  RECEIVED: "Đã nhận đồ",
  READY: "Giặt xong",
  PICKED_UP: "Khách đã lấy",
  CANCELLED: "Đã huỷ",
};

const PAYMENT_LABELS = {
  CASH: "Tiền mặt",
  CARD: "Thẻ",
};

const money = (value) => `${Number(value || 0).toLocaleString("vi-VN")} ₫`;

export default function App() {
  const [today, setToday] = useState("...");
  const [serviceTypes, setServiceTypes] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [orders, setOrders] = useState([]);
  const [allOrders, setAllOrders] = useState([]);
  const [form, setForm] = useState(INITIAL_FORM);
  const [filters, setFilters] = useState({ status: "", serviceType: "", washDate: "" });
  const [banner, setBanner] = useState(null);
  const [modalError, setModalError] = useState("");
  const [loadingOrders, setLoadingOrders] = useState(false);

  // Modal states
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [referenceModalOpen, setReferenceModalOpen] = useState(false);
  const [infoTab, setInfoTab] = useState("services");
  const [reportModalOpen, setReportModalOpen] = useState(false);

  const [rescheduleTarget, setRescheduleTarget] = useState(null);
  const [newWashDate, setNewWashDate] = useState("");
  const [historyPanel, setHistoryPanel] = useState(null);
  const [pickupTarget, setPickupTarget] = useState(null);
  const [pickupForm, setPickupForm] = useState({
    paymentMethod: "CASH",
    hasPartialLoss: false,
    lostWeightKg: "1",
    lossNote: "",
  });

  const [reportRange, setReportRange] = useState({ from: "2026-12-10", to: "2026-12-21" });
  const [reportData, setReportData] = useState(null);

  function closeAllModals() {
    setCreateModalOpen(false);
    setReferenceModalOpen(false);
    setReportModalOpen(false);
    setRescheduleTarget(null);
    setPickupTarget(null);
    setHistoryPanel(null);
    setModalError("");
  }

  async function refreshData(nextFilters = filters) {
    setLoadingOrders(true);
    try {
      const hasFilters = Boolean(nextFilters.status || nextFilters.serviceType || nextFilters.washDate);
      const [healthData, ordersData, customerData, unfilteredData] = await Promise.all([
        fetchHealth(),
        fetchOrders(nextFilters),
        fetchCustomers(),
        hasFilters ? fetchOrders({}) : Promise.resolve(null),
      ]);
      setToday(healthData.today);
      setOrders(ordersData.orders);
      setAllOrders(hasFilters ? unfilteredData.orders : ordersData.orders);
      setCustomers(customerData.customers);

      if (customerData.customers.length > 0) {
        setForm((prev) => {
          const exists = customerData.customers.some((c) => String(c.id) === String(prev.customerId));
          return exists ? prev : { ...prev, customerId: String(customerData.customers[0].id) };
        });
      }
    } catch (err) {
      setBanner({ type: "err", text: err.message });
    } finally {
      setLoadingOrders(false);
    }
  }

  useEffect(() => {
    refreshData(filters);
    fetchServiceTypes()
      .then((serviceData) => {
        setServiceTypes(serviceData.serviceTypes);
        if (serviceData.serviceTypes.length > 0) {
          setForm((prev) => {
            const exists = serviceData.serviceTypes.some((s) => s.code === prev.serviceType);
            return exists ? prev : { ...prev, serviceType: serviceData.serviceTypes[0].code };
          });
        }
      })
      .catch((err) => setBanner({ type: "err", text: err.message }));
  }, []);

  useEffect(() => {
    function onKeyDown(event) {
      if (event.key === "Escape") {
        closeAllModals();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const stats = useMemo(() => {
    const counts = { RECEIVED: 0, READY: 0, PICKED_UP: 0, CANCELLED: 0 };
    for (const order of allOrders) {
      if (counts[order.status] !== undefined) {
        counts[order.status] += 1;
      }
    }
    return counts;
  }, [allOrders]);

  const selectedService = useMemo(
    () => serviceTypes.find((s) => s.code === form.serviceType),
    [serviceTypes, form.serviceType]
  );

  const estimatedWashFee = useMemo(() => {
    if (!selectedService) return 0;
    const kg = Number(form.weightKg) || 0;
    return kg > 0 ? kg * selectedService.pricePerKg : 0;
  }, [selectedService, form.weightKg]);

  const reportSummary = useMemo(() => {
    if (!reportData?.customers) return null;
    return reportData.customers.reduce(
      (acc, row) => ({
        orders: acc.orders + row.pickedUpOrders,
        late: acc.late + row.lateOrders,
        amount: acc.amount + row.totalAmount,
      }),
      { orders: 0, late: 0, amount: 0 }
    );
  }, [reportData]);

  const hasActiveFilters = Boolean(filters.status || filters.serviceType || filters.washDate);

  function openCreateModal() {
    closeAllModals();
    setCreateModalOpen(true);
  }

  function openReferenceModal(tab = "services") {
    closeAllModals();
    setInfoTab(tab);
    setReferenceModalOpen(true);
  }

  async function openReportModal() {
    closeAllModals();
    setReportModalOpen(true);
    try {
      const data = await fetchCustomerReport(reportRange.from, reportRange.to);
      setReportData(data);
    } catch (err) {
      setModalError(err.message);
    }
  }

  async function handleCreate(event) {
    event.preventDefault();
    setModalError("");
    try {
      const payload = {
        ...form,
        customerId: Number(form.customerId),
        weightKg: Number(form.weightKg),
      };
      const data = await createOrder(payload);
      setBanner({
        type: "ok",
        text: `Đã tạo đơn #${data.order.id} (${data.order.serviceType?.name}, ${data.order.weightKg} kg · ${money(data.order.washFee)})`,
      });
      setForm((prev) => ({
        ...INITIAL_FORM,
        customerId: prev.customerId,
        serviceType: prev.serviceType,
      }));
      setCreateModalOpen(false);
      await refreshData(filters);
    } catch (err) {
      setModalError(err.message);
    }
  }

  function changeFilter(field, value) {
    const next = { ...filters, [field]: value };
    setFilters(next);
    refreshData(next);
  }

  function resetFilters() {
    const empty = { status: "", serviceType: "", washDate: "" };
    setFilters(empty);
    refreshData(empty);
  }

  function toggleStatusStat(statusKey) {
    const nextStatus = filters.status === statusKey ? "" : statusKey;
    changeFilter("status", nextStatus);
  }

  async function handleMarkReady(orderId) {
    try {
      const data = await markOrderReady(orderId);
      setBanner({
        type: "ok",
        text: `Đơn #${data.order.id} đã giặt xong. Hạn lấy đồ: ${data.order.pickupDeadline}`,
      });
      await refreshData(filters);
    } catch (err) {
      setBanner({ type: "err", text: err.message });
    }
  }

  function openReschedule(order) {
    closeAllModals();
    setRescheduleTarget(order);
    setNewWashDate(order.washDate);
  }

  async function handleRescheduleSubmit(event) {
    event.preventDefault();
    if (!rescheduleTarget) return;
    setModalError("");
    try {
      const data = await rescheduleOrder(rescheduleTarget.id, newWashDate);
      setBanner({
        type: "ok",
        text: `Đã dời đơn #${data.order.id} sang ${data.order.washDate} (phí lần này: ${money(data.fee)})`,
      });
      setRescheduleTarget(null);
      setHistoryPanel({ order: data.order, history: data.history });
      await refreshData(filters);
    } catch (err) {
      setModalError(err.message);
    }
  }

  async function handleViewHistory(orderId) {
    try {
      const data = await fetchOrderDetail(orderId);
      closeAllModals();
      setHistoryPanel({ order: data.order, history: data.history });
    } catch (err) {
      setBanner({ type: "err", text: err.message });
    }
  }

  function openPickup(order) {
    closeAllModals();
    setPickupTarget(order);
    setPickupForm({
      paymentMethod: "CASH",
      hasPartialLoss: false,
      lostWeightKg: "1",
      lossNote: "",
    });
  }

  async function handlePickupSubmit(event) {
    event.preventDefault();
    if (!pickupTarget) return;
    setModalError("");
    try {
      const payload = { paymentMethod: pickupForm.paymentMethod };
      if (pickupForm.hasPartialLoss) {
        payload.lostWeightKg = Number(pickupForm.lostWeightKg);
        if (pickupForm.lossNote.trim()) {
          payload.lossNote = pickupForm.lossNote.trim();
        }
      }
      const data = await pickupOrder(pickupTarget.id, payload);
      const o = data.order;
      const lossSummary =
        o.lostWeightKg > 0
          ? ` · Thất lạc ${o.lostWeightKg} kg, bồi thường ${money(o.compensationAmount)}`
          : "";
      setBanner({
        type: "ok",
        text: `Đơn #${o.id} đã giao khách (${PAYMENT_LABELS[o.paymentMethod] || o.paymentMethod}) · Phí lưu kho: ${money(o.storageFee)} · +${o.pointsEarned} điểm${lossSummary}`,
      });
      setPickupTarget(null);
      await refreshData(filters);
    } catch (err) {
      setModalError(err.message);
    }
  }

  async function handleFetchReport(event) {
    event.preventDefault();
    setModalError("");
    try {
      const data = await fetchCustomerReport(reportRange.from, reportRange.to);
      setReportData(data);
    } catch (err) {
      setModalError(err.message);
    }
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="2" width="18" height="20" rx="3" />
              <circle cx="12" cy="13" r="5" />
              <circle cx="8" cy="6" r="1" fill="currentColor" stroke="none" />
              <circle cx="11" cy="6" r="1" fill="currentColor" stroke="none" />
            </svg>
          </div>
          <div>
            <div className="brand-row">
              <h1>LaundryGo</h1>
              <span className="system-date-pill">
                <span className="pill-dot" />
                Hôm nay: <strong>{today}</strong>
              </span>
            </div>
            <p className="subtitle">Quản lý đơn giặt là nội bộ</p>
          </div>
        </div>

        <div className="topbar-actions">
          <button type="button" className="btn btn-outline" onClick={() => openReferenceModal("services")}>
            Dịch vụ & Khách hàng
          </button>
          <button type="button" className="btn btn-outline" onClick={openReportModal}>
            Báo cáo theo khách
          </button>
          <button type="button" className="btn btn-primary" onClick={openCreateModal}>
            + Tạo đơn giặt
          </button>
        </div>
      </header>

      {banner && (
        <div className={`banner ${banner.type}`} role="alert">
          <span className="banner-text">{banner.text}</span>
          <button
            type="button"
            className="banner-close"
            aria-label="Đóng thông báo"
            onClick={() => setBanner(null)}
          >
            ×
          </button>
        </div>
      )}

      <section className="stats-grid" aria-label="Tổng quan trạng thái đơn">
        <button
          type="button"
          className={`stat-card stat-received ${filters.status === "RECEIVED" ? "active" : ""}`}
          onClick={() => toggleStatusStat("RECEIVED")}
        >
          <span className="stat-label">Đã nhận đồ</span>
          <strong className="stat-value">{stats.RECEIVED}</strong>
        </button>
        <button
          type="button"
          className={`stat-card stat-ready ${filters.status === "READY" ? "active" : ""}`}
          onClick={() => toggleStatusStat("READY")}
        >
          <span className="stat-label">Giặt xong (Chờ lấy)</span>
          <strong className="stat-value">{stats.READY}</strong>
        </button>
        <button
          type="button"
          className={`stat-card stat-picked ${filters.status === "PICKED_UP" ? "active" : ""}`}
          onClick={() => toggleStatusStat("PICKED_UP")}
        >
          <span className="stat-label">Khách đã lấy</span>
          <strong className="stat-value">{stats.PICKED_UP}</strong>
        </button>
        <button
          type="button"
          className={`stat-card stat-cancelled ${filters.status === "CANCELLED" ? "active" : ""}`}
          onClick={() => toggleStatusStat("CANCELLED")}
        >
          <span className="stat-label">Đã huỷ</span>
          <strong className="stat-value">{stats.CANCELLED}</strong>
        </button>
      </section>

      <section className="card orders-card">
        <div className="orders-header">
          <div>
            <h2>Danh sách đơn giặt</h2>
            <p className="card-desc">
              Hiển thị <strong>{orders.length}</strong> / {allOrders.length} đơn
            </p>
          </div>

          <div className="filter-inline">
            <select
              aria-label="Lọc theo trạng thái"
              value={filters.status}
              onChange={(e) => changeFilter("status", e.target.value)}
            >
              <option value="">Tất cả trạng thái</option>
              {Object.entries(STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>

            <select
              aria-label="Lọc theo loại dịch vụ"
              value={filters.serviceType}
              onChange={(e) => changeFilter("serviceType", e.target.value)}
            >
              <option value="">Tất cả dịch vụ</option>
              {serviceTypes.map((service) => (
                <option key={service.id} value={service.code}>{service.name}</option>
              ))}
            </select>

            <input
              type="date"
              aria-label="Lọc theo ngày giặt"
              value={filters.washDate}
              onChange={(e) => changeFilter("washDate", e.target.value)}
            />

            {hasActiveFilters && (
              <button type="button" className="btn btn-ghost" onClick={resetFilters}>
                Xóa lọc
              </button>
            )}
          </div>
        </div>

        <div className="table-wrap table-scroll">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Khách hàng</th>
                <th>Dịch vụ</th>
                <th className="num">Kg</th>
                <th>Ngày giặt</th>
                <th className="num">Tiền giặt</th>
                <th>Dời lịch</th>
                <th>Hạn lấy / Lấy đồ</th>
                <th>Lưu kho · Điểm · TT</th>
                <th>Trạng thái</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {loadingOrders && orders.length === 0 ? (
                <tr>
                  <td colSpan="11" className="empty-cell">Đang tải danh sách đơn...</td>
                </tr>
              ) : orders.length === 0 ? (
                <tr>
                  <td colSpan="11" className="empty-cell">Không tìm thấy đơn giặt phù hợp với bộ lọc hiện tại.</td>
                </tr>
              ) : (
                orders.map((order) => (
                  <tr key={order.id}>
                    <td className="order-id">#{order.id}</td>
                    <td>
                      <div className="cell-main">{order.customer?.name}</div>
                      <div className="cell-sub">KH #{order.customer?.id}</div>
                    </td>
                    <td>
                      <div className="cell-main">{order.serviceType?.name}</div>
                      <div className="cell-sub">{order.serviceType?.code}</div>
                    </td>
                    <td className="num">{order.weightKg} kg</td>
                    <td className="mono">{order.washDate}</td>
                    <td className="num mono">{money(order.washFee)}</td>
                    <td>
                      {order.rescheduleCount > 0 ? (
                        <div className="cell-stack">
                          <span className="pill-subtle">{order.rescheduleCount}/2 lần</span>
                          <span className="cell-sub mono">+{money(order.rescheduleFee)}</span>
                        </div>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td>
                      {order.pickupDeadline ? (
                        <div className="cell-stack mono">
                          <span>Hạn: {order.pickupDeadline}</span>
                          {order.pickedUpDate && <span className="cell-sub">Lấy: {order.pickedUpDate}</span>}
                        </div>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td>
                      {order.status === "PICKED_UP" ? (
                        <div className="cell-stack">
                          <span className="mono">Kho: {money(order.storageFee)}</span>
                          <span className="cell-sub">
                            +{order.pointsEarned} điểm
                            {order.paymentMethod ? ` · ${PAYMENT_LABELS[order.paymentMethod] || order.paymentMethod}` : ""}
                          </span>
                          {order.lostWeightKg > 0 && (
                            <span className="loss-tag">
                              Mất {order.lostWeightKg}kg · Bù {money(order.compensationAmount)}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td>
                      <span className={`status-badge status-${order.status.toLowerCase()}`}>
                        {STATUS_LABELS[order.status] || order.status}
                      </span>
                    </td>
                    <td>
                      <div className="actions-cell">
                        {order.status === "RECEIVED" && (
                          <>
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              onClick={() => handleMarkReady(order.id)}
                            >
                              Giặt xong
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-outline"
                              onClick={() => openReschedule(order)}
                            >
                              Dời lịch
                            </button>
                          </>
                        )}
                        {order.status === "READY" && (
                          <button
                            type="button"
                            className="btn btn-sm btn-accent"
                            onClick={() => openPickup(order)}
                          >
                            Lấy đồ
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          onClick={() => handleViewHistory(order.id)}
                        >
                          Lịch sử{order.rescheduleCount > 0 ? ` (${order.rescheduleCount})` : ""}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Modal 1: Tạo đơn giặt mới */}
      {createModalOpen && (
        <div className="modal-backdrop" onClick={closeAllModals}>
          <div className="modal-card" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3>Tạo đơn giặt mới</h3>
                <p className="card-desc">Tự động tính tiền giặt và kiểm tra sức chứa máy theo ngày.</p>
              </div>
              <button type="button" className="modal-close" onClick={closeAllModals}>
                ×
              </button>
            </div>

            {modalError && <div className="banner err modal-banner">{modalError}</div>}

            <div className="estimate-row">
              <span>Tạm tính tiền giặt</span>
              <strong>{money(estimatedWashFee)}</strong>
            </div>

            <form className="modal-form" onSubmit={handleCreate}>
              <label className="field">
                <span>Khách hàng</span>
                <select
                  value={form.customerId}
                  onChange={(e) => setForm({ ...form, customerId: e.target.value })}
                >
                  {customers.map((customer) => (
                    <option key={customer.id} value={customer.id}>
                      #{customer.id} · {customer.name} ({customer.points} điểm)
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span>Loại dịch vụ</span>
                <select
                  value={form.serviceType}
                  onChange={(e) => setForm({ ...form, serviceType: e.target.value })}
                >
                  {serviceTypes.map((service) => (
                    <option key={service.id} value={service.code}>
                      {service.name} ({money(service.pricePerKg)}/kg · tối đa {service.dailyCapacityKg} kg/ngày)
                    </option>
                  ))}
                </select>
              </label>

              <div className="two-col">
                <label className="field">
                  <span>Số kg (1–20)</span>
                  <input
                    type="number"
                    min="1"
                    max="20"
                    required
                    value={form.weightKg}
                    onChange={(e) => setForm({ ...form, weightKg: e.target.value })}
                  />
                </label>

                <label className="field">
                  <span>Ngày giặt</span>
                  <input
                    type="date"
                    required
                    value={form.washDate}
                    onChange={(e) => setForm({ ...form, washDate: e.target.value })}
                  />
                </label>
              </div>

              <div className="modal-actions">
                <button type="button" className="btn btn-outline" onClick={closeAllModals}>
                  Huỷ
                </button>
                <button type="submit" className="btn btn-primary">
                  Tạo đơn giặt
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: Tra cứu Dịch vụ & Khách hàng */}
      {referenceModalOpen && (
        <div className="modal-backdrop" onClick={closeAllModals}>
          <div className="modal-card modal-wide" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3>Tra cứu Dịch vụ & Khách hàng</h3>
                <p className="card-desc">Bảng giá, sức chứa máy mỗi ngày và điểm thưởng khách hàng hiện tại.</p>
              </div>
              <button type="button" className="modal-close" onClick={closeAllModals}>
                ×
              </button>
            </div>

            <div className="segmented-tabs modal-tabs">
              <button
                type="button"
                className={infoTab === "services" ? "active" : ""}
                onClick={() => setInfoTab("services")}
              >
                Loại dịch vụ ({serviceTypes.length})
              </button>
              <button
                type="button"
                className={infoTab === "customers" ? "active" : ""}
                onClick={() => setInfoTab("customers")}
              >
                Khách hàng & Điểm ({customers.length})
              </button>
            </div>

            {infoTab === "services" ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Mã dịch vụ</th>
                      <th>Tên dịch vụ</th>
                      <th className="num">Giá mỗi kg</th>
                      <th className="num">Sức chứa mỗi ngày</th>
                    </tr>
                  </thead>
                  <tbody>
                    {serviceTypes.map((service) => (
                      <tr key={service.id}>
                        <td className="order-id">#{service.id}</td>
                        <td><span className="code-tag">{service.code}</span></td>
                        <td><strong>{service.name}</strong></td>
                        <td className="num mono">{money(service.pricePerKg)}</td>
                        <td className="num"><span className="capacity-chip">{service.dailyCapacityKg} kg/ngày</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Mã khách</th>
                      <th>Tên khách hàng</th>
                      <th className="num">Điểm thưởng hiện có</th>
                    </tr>
                  </thead>
                  <tbody>
                    {customers.map((customer) => (
                      <tr key={customer.id}>
                        <td className="order-id">#{customer.id}</td>
                        <td><strong>{customer.name}</strong></td>
                        <td className="num"><span className="points-chip">{customer.points} điểm</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="modal-actions">
              <button type="button" className="btn btn-primary" onClick={closeAllModals}>
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 3: Báo cáo theo khách */}
      {reportModalOpen && (
        <div className="modal-backdrop" onClick={closeAllModals}>
          <div className="modal-card modal-xl" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3>Báo cáo theo khách (theo ngày lấy đồ)</h3>
                <p className="card-desc">
                  Chỉ tính đơn <code>PICKED_UP</code> trong khoảng ngày chọn, sắp xếp theo mã khách tăng dần.
                </p>
              </div>
              <button type="button" className="modal-close" onClick={closeAllModals}>
                ×
              </button>
            </div>

            {modalError && <div className="banner err modal-banner">{modalError}</div>}

            <form className="report-toolbar" onSubmit={handleFetchReport}>
              <label className="field inline">
                <span>Từ ngày</span>
                <input
                  type="date"
                  value={reportRange.from}
                  onChange={(e) => setReportRange({ ...reportRange, from: e.target.value })}
                />
              </label>
              <label className="field inline">
                <span>Đến ngày</span>
                <input
                  type="date"
                  value={reportRange.to}
                  onChange={(e) => setReportRange({ ...reportRange, to: e.target.value })}
                />
              </label>
              <button type="submit" className="btn btn-primary">
                Xem báo cáo
              </button>
            </form>

            {reportData && (
              <div className="report-body">
                <div className="report-summary-strip">
                  <div className="summary-item">
                    <span>Khoảng ngày</span>
                    <strong className="mono">{reportData.from} → {reportData.to}</strong>
                  </div>
                  <div className="summary-item">
                    <span>Số khách</span>
                    <strong>{reportData.customers.length}</strong>
                  </div>
                  <div className="summary-item">
                    <span>Tổng đơn đã lấy</span>
                    <strong>{reportSummary?.orders || 0}</strong>
                  </div>
                  <div className="summary-item">
                    <span>Đơn lấy trễ</span>
                    <strong>{reportSummary?.late || 0}</strong>
                  </div>
                  <div className="summary-item highlight">
                    <span>Tổng tiền</span>
                    <strong className="mono">{money(reportSummary?.amount || 0)}</strong>
                  </div>
                </div>

                {reportData.customers.length === 0 ? (
                  <p className="empty-box">Không có đơn đã lấy nào trong khoảng ngày đã chọn.</p>
                ) : (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Mã khách</th>
                          <th>Tên khách hàng</th>
                          <th className="num">Số đơn đã lấy</th>
                          <th className="num">Số đơn lấy trễ</th>
                          <th className="num">Tổng tiền</th>
                        </tr>
                      </thead>
                      <tbody>
                        {reportData.customers.map((row) => (
                          <tr key={row.customerId}>
                            <td className="order-id">#{row.customerId}</td>
                            <td><strong>{row.customerName}</strong></td>
                            <td className="num">{row.pickedUpOrders}</td>
                            <td className="num">
                              {row.lateOrders > 0 ? (
                                <span className="late-pill">{row.lateOrders}</span>
                              ) : (
                                <span className="muted">0</span>
                              )}
                            </td>
                            <td className="num mono"><strong>{money(row.totalAmount)}</strong></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            <div className="modal-actions">
              <button type="button" className="btn btn-outline" onClick={closeAllModals}>
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 4: Dời lịch giặt */}
      {rescheduleTarget && (
        <div className="modal-backdrop" onClick={closeAllModals}>
          <div className="modal-card" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3>Dời lịch giặt — Đơn #{rescheduleTarget.id}</h3>
                <p className="card-desc">
                  {rescheduleTarget.customer?.name} · {rescheduleTarget.serviceType?.name} ({rescheduleTarget.weightKg} kg)
                </p>
              </div>
              <button type="button" className="modal-close" onClick={closeAllModals}>
                ×
              </button>
            </div>

            {modalError && <div className="banner err modal-banner">{modalError}</div>}

            <div className="modal-info-grid">
              <div>
                <span>Ngày giặt hiện tại</span>
                <strong className="mono">{rescheduleTarget.washDate}</strong>
              </div>
              <div>
                <span>Số lần đã dời</span>
                <strong>{rescheduleTarget.rescheduleCount} / 2</strong>
              </div>
              <div>
                <span>Phí dời đã cộng</span>
                <strong className="mono">{money(rescheduleTarget.rescheduleFee)}</strong>
              </div>
            </div>

            <div className="hint-box">
              Ngày mới phải sau ngày hiện tại và cách tối đa <strong>5 ngày</strong>. Phí: ngày đầu <strong>6.000 ₫</strong>, mỗi ngày tiếp theo <strong>9.000 ₫</strong>.
            </div>

            <form className="modal-form" onSubmit={handleRescheduleSubmit}>
              <label className="field">
                <span>Ngày giặt mới</span>
                <input
                  type="date"
                  required
                  value={newWashDate}
                  onChange={(e) => setNewWashDate(e.target.value)}
                />
              </label>
              <div className="modal-actions">
                <button type="button" className="btn btn-outline" onClick={closeAllModals}>
                  Huỷ
                </button>
                <button type="submit" className="btn btn-primary">
                  Xác nhận dời lịch
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 5: Khách lấy đồ & thất lạc một phần */}
      {pickupTarget && (
        <div className="modal-backdrop" onClick={closeAllModals}>
          <div className="modal-card" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3>Khách lấy đồ — Đơn #{pickupTarget.id}</h3>
                <p className="card-desc">
                  {pickupTarget.customer?.name} · {pickupTarget.serviceType?.name} ({pickupTarget.weightKg} kg)
                </p>
              </div>
              <button type="button" className="modal-close" onClick={closeAllModals}>
                ×
              </button>
            </div>

            {modalError && <div className="banner err modal-banner">{modalError}</div>}

            <div className="modal-info-grid">
              <div>
                <span>Tiền giặt</span>
                <strong className="mono">{money(pickupTarget.washFee)}</strong>
              </div>
              <div>
                <span>Hạn lấy đồ</span>
                <strong className="mono">{pickupTarget.pickupDeadline}</strong>
              </div>
              <div>
                <span>Ngày hôm nay</span>
                <strong className="mono">{today}</strong>
              </div>
            </div>

            <form className="modal-form" onSubmit={handlePickupSubmit}>
              <label className="field">
                <span>Hình thức thanh toán (bắt buộc)</span>
                <select
                  value={pickupForm.paymentMethod}
                  onChange={(e) => setPickupForm({ ...pickupForm, paymentMethod: e.target.value })}
                >
                  <option value="CASH">Tiền mặt (CASH)</option>
                  <option value="CARD">Thẻ (CARD)</option>
                </select>
              </label>

              <div className="loss-box">
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={pickupForm.hasPartialLoss}
                    onChange={(e) => setPickupForm({ ...pickupForm, hasPartialLoss: e.target.checked })}
                  />
                  <span>Ghi nhận đồ giặt bị thất lạc một phần (tùy chọn)</span>
                </label>

                {pickupForm.hasPartialLoss && (
                  <div className="loss-fields">
                    <p className="hint-inline">
                      Miễn phí lưu kho, bồi thường <strong>2× giá dịch vụ/kg</strong> phần thất lạc, cộng điểm theo phần giao đủ nếu đúng hạn.
                    </p>
                    <div className="two-col">
                      <label className="field">
                        <span>Số kg thất lạc (1–{Math.max(1, pickupTarget.weightKg - 1)})</span>
                        <input
                          type="number"
                          min="1"
                          max={Math.max(1, pickupTarget.weightKg - 1)}
                          required
                          value={pickupForm.lostWeightKg}
                          onChange={(e) => setPickupForm({ ...pickupForm, lostWeightKg: e.target.value })}
                        />
                      </label>
                      <label className="field">
                        <span>Ghi chú thất lạc</span>
                        <input
                          type="text"
                          placeholder="VD: Thất lạc 2 áo sơ mi"
                          value={pickupForm.lossNote}
                          onChange={(e) => setPickupForm({ ...pickupForm, lossNote: e.target.value })}
                        />
                      </label>
                    </div>
                  </div>
                )}
              </div>

              <div className="modal-actions">
                <button type="button" className="btn btn-outline" onClick={closeAllModals}>
                  Huỷ
                </button>
                <button type="submit" className="btn btn-accent">
                  Xác nhận lấy đồ
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 6: Lịch sử dời lịch */}
      {historyPanel && (
        <div className="modal-backdrop" onClick={closeAllModals}>
          <div className="modal-card modal-wide" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3>Lịch sử dời lịch — Đơn #{historyPanel.order.id}</h3>
                <p className="card-desc">
                  {historyPanel.order.customer?.name} · {historyPanel.order.serviceType?.name} · Ngày giặt hiện tại: {historyPanel.order.washDate}
                </p>
              </div>
              <button type="button" className="modal-close" onClick={closeAllModals}>
                ×
              </button>
            </div>

            <div className="modal-info-grid">
              <div>
                <span>Trạng thái</span>
                <strong>{STATUS_LABELS[historyPanel.order.status] || historyPanel.order.status}</strong>
              </div>
              <div>
                <span>Tổng số lần dời</span>
                <strong>{historyPanel.order.rescheduleCount} / 2</strong>
              </div>
              <div>
                <span>Tổng phí dời lịch</span>
                <strong className="mono">{money(historyPanel.order.rescheduleFee)}</strong>
              </div>
            </div>

            {historyPanel.history.length === 0 ? (
              <p className="empty-box">Chưa có bản ghi lịch sử dời lịch nào được lưu trong MySQL cho đơn này.</p>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Lần</th>
                      <th>Ngày giặt trước</th>
                      <th>Ngày giặt sau</th>
                      <th className="num">Số ngày dời</th>
                      <th className="num">Phí dời</th>
                      <th>Ngày thực hiện</th>
                    </tr>
                  </thead>
                  <tbody>
                    {historyPanel.history.map((log, index) => (
                      <tr key={log.id}>
                        <td className="order-id">#{index + 1}</td>
                        <td className="mono">{log.oldWashDate}</td>
                        <td className="mono"><strong>{log.newWashDate}</strong></td>
                        <td className="num">{log.movedDays} ngày</td>
                        <td className="num mono">{money(log.fee)}</td>
                        <td className="mono">{log.rescheduledDate}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="modal-actions">
              <button type="button" className="btn btn-primary" onClick={closeAllModals}>
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
