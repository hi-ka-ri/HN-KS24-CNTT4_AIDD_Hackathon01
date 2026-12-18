import { useEffect, useState } from "react";
import {
  createOrder,
  fetchCustomers,
  fetchHealth,
  fetchOrderDetail,
  fetchOrders,
  fetchServiceTypes,
  markOrderReady,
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

const money = (value) => `${Number(value || 0).toLocaleString("vi-VN")} VND`;

export default function App() {
  const [today, setToday] = useState("...");
  const [serviceTypes, setServiceTypes] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [orders, setOrders] = useState([]);
  const [form, setForm] = useState(INITIAL_FORM);
  const [filters, setFilters] = useState({ status: "", serviceType: "", washDate: "" });
  const [banner, setBanner] = useState(null);
  const [rescheduleTarget, setRescheduleTarget] = useState(null);
  const [newWashDate, setNewWashDate] = useState("");
  const [historyPanel, setHistoryPanel] = useState(null);

  async function refreshList(nextFilters = filters) {
    try {
      const [healthData, ordersData] = await Promise.all([fetchHealth(), fetchOrders(nextFilters)]);
      setToday(healthData.today);
      setOrders(ordersData.orders);
    } catch (err) {
      setBanner({ type: "err", text: err.message });
    }
  }

  useEffect(() => {
    refreshList();
    Promise.all([fetchServiceTypes(), fetchCustomers()])
      .then(([serviceData, customerData]) => {
        setServiceTypes(serviceData.serviceTypes);
        setCustomers(customerData.customers);
      })
      .catch((err) => setBanner({ type: "err", text: err.message }));
  }, []);

  async function handleCreate(event) {
    event.preventDefault();
    try {
      const payload = { ...form, customerId: Number(form.customerId), weightKg: Number(form.weightKg) };
      const data = await createOrder(payload);
      setBanner({ type: "ok", text: `Đã tạo đơn #${data.order.id}` });
      setForm(INITIAL_FORM);
      await refreshList();
    } catch (err) {
      setBanner({ type: "err", text: err.message });
    }
  }

  function changeFilter(field, value) {
    const next = { ...filters, [field]: value };
    setFilters(next);
    refreshList(next);
  }

  async function handleMarkReady(orderId) {
    try {
      const data = await markOrderReady(orderId);
      setBanner({
        type: "ok",
        text: `Đơn #${data.order.id} đã giặt xong. Hạn lấy đồ: ${data.order.pickupDeadline}`,
      });
      await refreshList();
    } catch (err) {
      setBanner({ type: "err", text: err.message });
    }
  }

  function openReschedule(order) {
    setRescheduleTarget(order);
    setNewWashDate(order.washDate);
  }

  async function handleRescheduleSubmit(event) {
    event.preventDefault();
    if (!rescheduleTarget) return;
    try {
      const data = await rescheduleOrder(rescheduleTarget.id, newWashDate);
      setBanner({
        type: "ok",
        text: `Đã dời đơn #${data.order.id} sang ${data.order.washDate} (phí lần này: ${money(data.fee)})`,
      });
      setRescheduleTarget(null);
      setHistoryPanel({ order: data.order, history: data.history });
      await refreshList();
    } catch (err) {
      setBanner({ type: "err", text: err.message });
    }
  }

  async function handleViewHistory(orderId) {
    try {
      const data = await fetchOrderDetail(orderId);
      setHistoryPanel({ order: data.order, history: data.history });
    } catch (err) {
      setBanner({ type: "err", text: err.message });
    }
  }

  return (
    <div>
      <h1>LaundryGo</h1>
      <div className="meta">Quản lý đơn giặt là · Ngày hệ thống: {today}</div>

      {banner && <div className={`banner ${banner.type}`}>{banner.text}</div>}

      <div className="card">
        <h3>Tạo đơn giặt</h3>
        <form className="form-grid" onSubmit={handleCreate}>
          <select value={form.customerId} onChange={(e) => setForm({ ...form, customerId: e.target.value })}>
            {customers.map((customer) => (
              <option key={customer.id} value={customer.id}>{customer.name}</option>
            ))}
          </select>
          <select value={form.serviceType} onChange={(e) => setForm({ ...form, serviceType: e.target.value })}>
            {serviceTypes.map((service) => (
              <option key={service.id} value={service.code}>
                {service.name} ({money(service.pricePerKg)}/kg)
              </option>
            ))}
          </select>
          <label>
            Số kg <input type="number" min="1" max="20" value={form.weightKg} onChange={(e) => setForm({ ...form, weightKg: e.target.value })} />
          </label>
          <label>
            Ngày giặt <input type="date" value={form.washDate} onChange={(e) => setForm({ ...form, washDate: e.target.value })} />
          </label>
          <span />
          <button type="submit">Tạo đơn</button>
        </form>
      </div>

      <div className="card">
        <div className="filter-row">
          <select value={filters.status} onChange={(e) => changeFilter("status", e.target.value)}>
            <option value="">Tất cả trạng thái</option>
            {Object.entries(STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
          <select value={filters.serviceType} onChange={(e) => changeFilter("serviceType", e.target.value)}>
            <option value="">Tất cả dịch vụ</option>
            {serviceTypes.map((service) => (
              <option key={service.id} value={service.code}>{service.name}</option>
            ))}
          </select>
          <label>
            Ngày giặt <input type="date" value={filters.washDate} onChange={(e) => changeFilter("washDate", e.target.value)} />
          </label>
        </div>
        <table>
          <thead>
            <tr>
              <th>ID</th><th>Khách</th><th>Dịch vụ</th><th>Số kg</th><th>Ngày giặt</th><th>Tiền giặt</th><th>Dời lịch</th><th>Hạn lấy</th><th>Trạng thái</th><th>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((order) => (
              <tr key={order.id}>
                <td>{order.id}</td>
                <td>{order.customer?.name}</td>
                <td>{order.serviceType?.name}</td>
                <td>{order.weightKg}</td>
                <td>{order.washDate}</td>
                <td>{money(order.washFee)}</td>
                <td>{order.rescheduleCount > 0 ? `${order.rescheduleCount} lần (${money(order.rescheduleFee)})` : "0"}</td>
                <td>{order.pickupDeadline || ""}</td>
                <td>{STATUS_LABELS[order.status] || order.status}</td>
                <td className="actions-cell">
                  {order.status === "RECEIVED" && (
                    <>
                      <button type="button" onClick={() => handleMarkReady(order.id)}>
                        Giặt xong
                      </button>
                      <button type="button" className="secondary" onClick={() => openReschedule(order)}>
                        Dời lịch
                      </button>
                    </>
                  )}
                  <button type="button" className="secondary" onClick={() => handleViewHistory(order.id)}>
                    Lịch sử
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {rescheduleTarget && (
        <div className="card">
          <h3>Dời lịch giặt — Đơn #{rescheduleTarget.id} ({rescheduleTarget.customer?.name})</h3>
          <div className="meta">
            Dịch vụ: {rescheduleTarget.serviceType?.name} · {rescheduleTarget.weightKg} kg · Ngày giặt hiện tại: {rescheduleTarget.washDate} · Đã dời: {rescheduleTarget.rescheduleCount}/2 lần
          </div>
          <form className="inline-form" onSubmit={handleRescheduleSubmit}>
            <label>
              Ngày giặt mới{" "}
              <input
                type="date"
                required
                value={newWashDate}
                onChange={(e) => setNewWashDate(e.target.value)}
              />
            </label>
            <button type="submit">Xác nhận dời lịch</button>
            <button type="button" className="secondary" onClick={() => setRescheduleTarget(null)}>
              Đóng
            </button>
          </form>
        </div>
      )}

      {historyPanel && (
        <div className="card">
          <div className="panel-header">
            <h3>Lịch sử dời lịch — Đơn #{historyPanel.order.id}</h3>
            <button type="button" className="secondary" onClick={() => setHistoryPanel(null)}>
              Đóng
            </button>
          </div>
          <div className="meta">
            Tổng số lần dời: {historyPanel.order.rescheduleCount} · Tổng phí dời lịch: {money(historyPanel.order.rescheduleFee)}
          </div>
          {historyPanel.history.length === 0 ? (
            <p className="empty-text">Chưa có bản ghi lịch sử dời lịch nào trong hệ thống cho đơn này.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Lần</th><th>Ngày giặt trước</th><th>Ngày giặt sau</th><th>Số ngày dời</th><th>Phí</th><th>Ngày dời</th>
                </tr>
              </thead>
              <tbody>
                {historyPanel.history.map((log, index) => (
                  <tr key={log.id}>
                    <td>{index + 1}</td>
                    <td>{log.oldWashDate}</td>
                    <td>{log.newWashDate}</td>
                    <td>{log.movedDays}</td>
                    <td>{money(log.fee)}</td>
                    <td>{log.rescheduledDate}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
