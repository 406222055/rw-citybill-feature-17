const api = {
  overview: "/api/overview",
  orders: "/api/orders",
  settlements: "/api/settlements",
  auditLogs: "/api/audit-logs",
};

const stateText = {
  draft: "待结算",
  settled: "待收款",
  paid: "已收款",
  cancelled: "已取消",
};

const vehicleText = {
  bike: "电动车",
  van: "面包车",
  truck: "厢货",
};

const actionText = {
  seed: "初始化",
  create: "创建订单",
  update: "修改订单",
  settle: "生成结算",
  pay: "确认收款",
  cancel: "取消订单",
  refund: "退款",
};

const fieldLabels = {
  orderNo: "订单号",
  customerName: "客户名称",
  origin: "起点",
  destination: "终点",
  vehicleType: "车型",
  distanceKm: "公里数",
  weightKg: "重量(kg)",
  urgent: "加急",
  baseFee: "基础费用",
  distanceFee: "里程费用",
  weightFee: "重量费用",
  urgentFee: "加急费用",
  totalFee: "应收总额",
  status: "状态",
  settlementId: "结算单ID",
  paymentMethod: "收款方式",
  remark: "订单备注",
  settlementRemark: "结算备注",
  createdAt: "创建时间",
  settlement_settlementNo: "结算单号",
  settlement_orderNo: "关联订单号",
  settlement_customerName: "结算客户",
  settlement_receivableFee: "结算金额",
  settlement_status: "结算状态",
  settlement_paymentMethod: "结算收款方式",
  settlement_remark: "结算备注",
  settlement_createdAt: "结算时间",
  refundAmount: "退款金额",
  refundMethod: "退款方式",
};

const money = (cent) => {
  if (cent === null || cent === undefined || cent === "") return "-";
  const n = Number(cent);
  if (isNaN(n)) return String(cent);
  return `¥${(n / 100).toFixed(2)}`;
};

function isFeeField(key) {
  return (
    key.endsWith("Fee") ||
    key === "totalFee" ||
    key === "settlement_receivableFee" ||
    key === "refundAmount"
  );
}

function formatFieldValue(key, value) {
  if (value === null || value === undefined || value === "") return "-";
  if (isFeeField(key)) return money(value);
  if (key === "urgent") return value ? "是" : "否";
  if (key === "status" || key === "settlement_status") {
    return stateText[value] || value;
  }
  if (key === "vehicleType") return vehicleText[value] || value;
  if (key.endsWith("At")) {
    try {
      return fmtTime(value);
    } catch (e) {
      return String(value);
    }
  }
  return String(value);
}

function fmtTime(value) {
  if (!value) return "-";
  return new Date(value).toLocaleString("zh-CN", { hour12: false });
}

async function request(url, options = {}) {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || "请求失败");
  }
  return data;
}

async function loadAll() {
  const [overview, orders, settlements, logs] = await Promise.all([
    request(api.overview),
    request(api.orders),
    request(api.settlements),
    request(api.auditLogs),
  ]);
  renderStats(overview);
  renderOrders(orders);
  renderSettlements(settlements);
  populateOperatorFilter(logs);
  renderAuditLogs(logs);
}

function renderStats(data) {
  const items = [
    ["订单总数", data.totalOrders],
    ["待结应收", money(data.receivableFee)],
    ["已收金额", money(data.paidFee)],
    ["待收订单", data.settledOrders],
  ];
  document.querySelector("#stats").innerHTML = items
    .map(([label, value]) => `<div class="stat"><span>${label}</span><strong>${value}</strong></div>`)
    .join("");
}

function renderOrders(orders) {
  document.querySelector("#orderCount").textContent = `${orders.length} 单`;
  document.querySelector("#orderRows").innerHTML = orders
    .map((order) => {
      const canSettle = order.status === "draft";
      const canPay = order.status === "settled";
      const canCancel = order.status === "draft" || order.status === "settled";
      const canUpdate = order.status === "draft";
      const canRefund = order.status === "paid";
      return `
        <tr>
          <td>
            <strong>${order.orderNo}</strong>
            <div class="route">${fmtTime(order.createdAt)}</div>
          </td>
          <td>
            ${escapeHtml(order.customerName)}
            <div class="route">${vehicleText[order.vehicleType] || order.vehicleType}${order.urgent ? " / 加急" : ""}</div>
          </td>
          <td>
            ${escapeHtml(order.origin)}
            <div class="route">到 ${escapeHtml(order.destination)}，${order.distanceKm} km，${order.weightKg} kg</div>
          </td>
          <td>
            <div class="fee">${money(order.totalFee)}</div>
            <div class="route">基础 ${money(order.baseFee)} / 里程 ${money(order.distanceFee)} / 重量 ${money(order.weightFee)}</div>
          </td>
          <td><span class="tag ${order.status}">${stateText[order.status]}</span></td>
          <td>
            <div class="actions">
              ${canUpdate ? `<button class="ghost small" onclick="updateOrder('${order.id}')">修改</button>` : ""}
              ${canSettle ? `<button onclick="settleOrder('${order.id}')">生成结算单</button>` : ""}
              ${canPay ? `<button class="secondary" onclick="payOrder('${order.id}')">确认收款</button>` : ""}
              ${canRefund ? `<button class="warn" onclick="refundOrder('${order.id}')">退款</button>` : ""}
              ${canCancel ? `<button class="warn" onclick="cancelOrder('${order.id}')">取消</button>` : ""}
            </div>
          </td>
        </tr>
      `;
    })
    .join("");
}

function renderSettlements(items) {
  const statusMap = { unpaid: "待收款", paid: "已收款", refunded: "已退款" };
  document.querySelector("#settlementList").innerHTML =
    items.length === 0
      ? `<p class="message">暂无结算单</p>`
      : items
          .map(
            (item) => `
            <div class="item">
              <div class="item-head">
                <span>${item.settlementNo}</span>
                <span>${money(item.receivableFee)}</span>
              </div>
              <p>${escapeHtml(item.customerName)} / ${item.orderNo}</p>
              <p>${statusMap[item.status] || item.status}，${fmtTime(item.createdAt)}</p>
            </div>
          `,
          )
          .join("");
}

function populateOperatorFilter(logs) {
  const operators = new Map();
  logs.forEach((log) => {
    if (log.operatorName) {
      operators.set(log.operatorName, `${log.operatorName}${log.operatorRole ? `（${log.operatorRole}）` : ""}`);
    }
  });
  const sel = document.querySelector("#filterOperator");
  const current = sel.value;
  const existing = new Set([...sel.options].map((o) => o.value));
  operators.forEach((label, value) => {
    if (!existing.has(value)) {
      const opt = document.createElement("option");
      opt.value = value;
      opt.textContent = label;
      sel.appendChild(opt);
    }

  });
  sel.value = current;
}

function buildDiffHtml(log) {
  const hasSnapshots = log.beforeSnapshot || log.afterSnapshot;
  if (!hasSnapshots) return "";
  const fields = log.changedFields && log.changedFields.length > 0
    ? log.changedFields
    : Array.from(
        new Set([
          ...Object.keys(log.beforeSnapshot || {}),
          ...Object.keys(log.afterSnapshot || {}),
        ]),
      ).sort();
  if (fields.length === 0) return "";
  const rows = fields
    .map((f) => {
      const label = fieldLabels[f] || f;
      const before = formatFieldValue(f, (log.beforeSnapshot || {})[f]);
      const after = formatFieldValue(f, (log.afterSnapshot || {})[f]);
      const isStatusChange = f === "status";
      const isAmountChange = isFeeField(f);
      let rowClass = "";
      if (isStatusChange) rowClass = "diff-status";
      else if (isAmountChange) rowClass = "diff-amount";
      return `
        <tr class="${rowClass}">
          <td class="diff-field">${escapeHtml(label)}</td>
          <td class="diff-before">${escapeHtml(before)}</td>
          <td class="diff-arrow">→</td>
          <td class="diff-after">${escapeHtml(after)}</td>
        </tr>
      `;
    })
    .join("");
  return `
    <div class="snapshot-toggle" onclick="toggleSnapshot(this)">
      <span class="caret">▶</span> 查看快照差异（${fields.length} 项变更）
    </div>
    <div class="snapshot-detail" style="display:none">
      <table class="diff-table">
        <thead>
          <tr><th>字段</th><th>变更前</th><th></th><th>变更后</th></tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;
}

function renderAuditLogs(items) {
  document.querySelector("#auditList").innerHTML =
    items.length === 0
      ? `<p class="message">暂无记录</p>`
      : items
          .map(
            (item) => {
              const hasOperator = item.operatorName;
              const operatorHtml = hasOperator
                ? `<div class="log-operator"><span class="op-role">${escapeHtml(item.operatorRole || "-")}</span> · <span class="op-name">${escapeHtml(item.operatorName)}</span></div>`
                : `<div class="log-operator legacy">旧版日志 · 无操作人信息</div>`;
              const actionLabel = actionText[item.action] || item.action;
              const diffHtml = buildDiffHtml(item);
              const legacyClass = !hasOperator && !item.changedFields ? "legacy-log" : "";
              return `
            <div class="item audit-item ${legacyClass}">
              <div class="item-head">
                <span class="log-action action-${item.action}">${escapeHtml(actionLabel)}</span>
                <span>${fmtTime(item.createdAt)}</span>
              </div>
              ${operatorHtml}
              <p>${escapeHtml(item.message)}</p>
              ${item.changedFields && item.changedFields.length > 0
                ? `<div class="log-chips">${item.changedFields
                    .map((f) => `<span class="chip">${escapeHtml(fieldLabels[f] || f)}</span>`)
                    .join("")}</div>`
                : ""}
              ${diffHtml}
            </div>
          `;
            },
          )
          .join("");
}

function toggleSnapshot(el) {
  const detail = el.nextElementSibling;
  const caret = el.querySelector(".caret");
  if (detail.style.display === "none") {
    detail.style.display = "block";
    caret.textContent = "▼";
  } else {
    detail.style.display = "none";
    caret.textContent = "▶";
  }
}

async function applyAuditFilter() {
  const params = new URLSearchParams();
  const operator = document.querySelector("#filterOperator").value;
  const action = document.querySelector("#filterAction").value;
  const start = document.querySelector("#filterStart").value;
  const end = document.querySelector("#filterEnd").value;
  if (operator) params.set("operator", operator);
  if (action) params.set("action", action);
  if (start) params.set("start", start);
  if (end) params.set("end", end);
  const url = params.toString() ? `${api.auditLogs}?${params.toString()}` : api.auditLogs;
  try {
    const logs = await request(url);
    renderAuditLogs(logs);
  } catch (err) {
    alert(err.message);
  }
}

function resetAuditFilter() {
  document.querySelector("#filterOperator").value = "";
  document.querySelector("#filterAction").value = "";
  document.querySelector("#filterStart").value = "";
  document.querySelector("#filterEnd").value = "";
  applyAuditFilter();
}

async function settleOrder(id) {
  await runAction(() =>
    request(`/api/orders/${id}/settle`, {
      method: "POST",
      body: JSON.stringify({ remark: "前端确认生成结算单" }),
    }),
  );
}

async function payOrder(id) {
  const paymentMethod = window.prompt("请输入收款方式", "bank");
  if (!paymentMethod) return;
  await runAction(() =>
    request(`/api/orders/${id}/pay`, {
      method: "POST",
      body: JSON.stringify({ paymentMethod }),
    }),
  );
}

async function cancelOrder(id) {
  if (!window.confirm("确认取消该订单？")) return;
  await runAction(() => request(`/api/orders/${id}/cancel`, { method: "POST" }));
}

function findOrderById(orders, id) {
  return orders.find((o) => o.id === id);
}

async function updateOrder(id) {
  try {
    const orders = await request(api.orders);
    const order = findOrderById(orders, id);
    if (!order) {
      alert("订单不存在");
      return;
    }
    const customerName = window.prompt("客户名称", order.customerName);
    if (customerName === null) return;
    const origin = window.prompt("起点", order.origin);
    if (origin === null) return;
    const destination = window.prompt("终点", order.destination);
    if (destination === null) return;
    const vehicleType = window.prompt("车型 (bike/van/truck)", order.vehicleType);
    if (vehicleType === null) return;
    const distanceKm = window.prompt("公里数", String(order.distanceKm));
    if (distanceKm === null) return;
    const weightKg = window.prompt("重量 kg", String(order.weightKg));
    if (weightKg === null) return;
    const urgentStr = window.prompt("加急？(true/false)", String(order.urgent));
    if (urgentStr === null) return;
    const remark = window.prompt("备注", order.remark || "");
    if (remark === null) return;
    const payload = {
      customerName,
      origin,
      destination,
      vehicleType,
      distanceKm: Number(distanceKm),
      weightKg: Number(weightKg),
      urgent: urgentStr === "true" || urgentStr === "1" || urgentStr === "yes",
      remark,
    };
    await runAction(() =>
      request(`/api/orders/${id}/update`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    );
  } catch (err) {
    alert(err.message);
  }
}

async function refundOrder(id) {
  try {
    const orders = await request(api.orders);
    const order = findOrderById(orders, id);
    if (!order) {
      alert("订单不存在");
      return;
    }
    const refundMethod = window.prompt("退款方式 (bank/cash/other)", "bank");
    if (!refundMethod) return;
    const refundAmountStr = window.prompt("退款金额（元）", (order.totalFee / 100).toFixed(2));
    if (refundAmountStr === null) return;
    const refundAmount = Math.round(Number(refundAmountStr) * 100);
    const remark = window.prompt("退款备注", "") || "";
    await runAction(() =>
      request(`/api/orders/${id}/refund`, {
        method: "POST",
        body: JSON.stringify({ refundMethod, refundAmount, remark }),
      }),
    );
  } catch (err) {
    alert(err.message);
  }
}

async function runAction(action) {
  try {
    await action();
    await loadAll();
  } catch (err) {
    alert(err.message);
  }
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

document.querySelector("#refreshBtn").addEventListener("click", loadAll);
document.querySelector("#applyFilterBtn").addEventListener("click", applyAuditFilter);
document.querySelector("#resetFilterBtn").addEventListener("click", resetAuditFilter);

document.querySelector("#orderForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const formData = new FormData(form);
  const payload = {
    customerName: formData.get("customerName"),
    origin: formData.get("origin"),
    destination: formData.get("destination"),
    vehicleType: formData.get("vehicleType"),
    distanceKm: Number(formData.get("distanceKm")),
    weightKg: Number(formData.get("weightKg")),
    urgent: formData.get("urgent") === "on",
    remark: formData.get("remark"),
  };
  const msg = document.querySelector("#formMsg");
  try {
    await request(api.orders, { method: "POST", body: JSON.stringify(payload) });
    form.reset();
    form.vehicleType.value = "van";
    form.distanceKm.value = "12";
    form.weightKg.value = "180";
    msg.textContent = "订单已创建，费用已计算。";
    await loadAll();
  } catch (err) {
    msg.textContent = err.message;
  }
});

loadAll().catch((err) => {
  document.querySelector("#formMsg").textContent = err.message;
});
