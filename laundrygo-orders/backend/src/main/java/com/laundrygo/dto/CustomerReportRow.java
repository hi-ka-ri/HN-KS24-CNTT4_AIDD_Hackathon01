package com.laundrygo.dto;

public class CustomerReportRow {
  private Long customerId;
  private String customerName;
  private int pickedUpOrders;
  private int lateOrders;
  private int totalAmount;

  public CustomerReportRow(Long customerId, String customerName) {
    this.customerId = customerId;
    this.customerName = customerName;
  }

  public void addOrder(boolean late, int orderTotal) {
    this.pickedUpOrders += 1;
    if (late) {
      this.lateOrders += 1;
    }
    this.totalAmount += orderTotal;
  }

  public Long getCustomerId() { return customerId; }
  public String getCustomerName() { return customerName; }
  public int getPickedUpOrders() { return pickedUpOrders; }
  public int getLateOrders() { return lateOrders; }
  public int getTotalAmount() { return totalAmount; }
}
