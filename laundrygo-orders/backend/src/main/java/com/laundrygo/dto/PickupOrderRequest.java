package com.laundrygo.dto;

public class PickupOrderRequest {
  private String paymentMethod;
  private Integer lostWeightKg;
  private String lossNote;

  public String getPaymentMethod() { return paymentMethod; }
  public void setPaymentMethod(String paymentMethod) { this.paymentMethod = paymentMethod; }

  public Integer getLostWeightKg() { return lostWeightKg; }
  public void setLostWeightKg(Integer lostWeightKg) { this.lostWeightKg = lostWeightKg; }

  public String getLossNote() { return lossNote; }
  public void setLossNote(String lossNote) { this.lossNote = lossNote; }
}
