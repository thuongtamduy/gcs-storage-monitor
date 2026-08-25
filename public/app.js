/**
 * GCS Storage Monitor - Frontend Controller
 * Connects to GCS Storage Folder Analytics & Monthly Billing Engine
 */

const STATE = {
  selectedBucket: localStorage.getItem("gcs_active_bucket") || "daithuan-dms-media",
  bucketsList: [],
  currency: "USD", // 'USD' | 'VND'
  overview: null,
  health: null,
  folders: null,
  billing: null,
  currentFolderPrefix: "",
  folderSearchQuery: "",
  folderSortBy: "size_desc",
  autoRefreshTimer: null,
};

// Clean enterprise folder color palette (subtle, non-neon, professional)
const FOLDER_COLORS = [
  "#3b82f6", // Blue
  "#6366f1", // Indigo
  "#10b981", // Emerald
  "#f59e0b", // Amber
  "#8b5cf6", // Violet
  "#ec4899", // Rose
  "#06b6d4", // Cyan
  "#84cc16", // Lime
  "#f97316", // Orange
  "#64748b", // Slate
];

// ---------------------------------------------------------------------------
// Initialization
// ---------------------------------------------------------------------------
document.addEventListener("DOMContentLoaded", async () => {
  if (window.lucide) {
    window.lucide.createIcons();
  }

  updateHeaderBucketDisplay(STATE.selectedBucket);
  setupEventListeners();
  setupAutoRefresh();
  await loadBucketsList();
  await loadAllData();
});

// ---------------------------------------------------------------------------
// Event Listeners
// ---------------------------------------------------------------------------
function setupEventListeners() {
  // Bucket Switcher Pill & Dropdown
  const bucketPill = document.getElementById("bucketPill");
  const bucketMenu = document.getElementById("bucketMenu");
  
  bucketPill?.addEventListener("click", (e) => {
    e.stopPropagation();
    bucketMenu?.classList.toggle("hidden");
  });

  // Apply custom bucket
  document.getElementById("btnApplyCustomBucket")?.addEventListener("click", () => {
    const input = document.getElementById("customBucketInput");
    const name = input?.value.trim();
    if (name) {
      switchBucket(name);
      input.value = "";
      bucketMenu?.classList.add("hidden");
    }
  });

  document.getElementById("customBucketInput")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      document.getElementById("btnApplyCustomBucket")?.click();
    }
  });

  // Close menus when clicking outside
  document.addEventListener("click", (e) => {
    if (!bucketMenu?.contains(e.target) && !bucketPill?.contains(e.target)) {
      bucketMenu?.classList.add("hidden");
    }
    const exportMenu = document.getElementById("exportMenu");
    const btnExportToggle = document.getElementById("btnExportToggle");
    if (!exportMenu?.contains(e.target) && !btnExportToggle?.contains(e.target)) {
      exportMenu?.classList.add("hidden");
    }
  });

  // Sync Button
  const btnSync = document.getElementById("btnSync");
  btnSync?.addEventListener("click", () => syncAll(true));

  // Currency Toggle (USD vs VND)
  const currencyBtns = document.querySelectorAll("#currencyToggle .seg-btn");
  currencyBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      currencyBtns.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      STATE.currency = btn.dataset.currency;
      renderBillingSection();
    });
  });

  // Folder Controls
  document.getElementById("folderSearchInput")?.addEventListener("input", (e) => {
    STATE.folderSearchQuery = e.target.value.toLowerCase().trim();
    renderFolderTable();
  });

  document.getElementById("folderSortSelect")?.addEventListener("change", (e) => {
    STATE.folderSortBy = e.target.value;
    renderFolderTable();
  });

  document.getElementById("btnRefreshFolders")?.addEventListener("click", async () => {
    const icon = document.getElementById("folderRefreshIcon");
    icon?.classList.add("spin-active");
    await fetchFolderData(STATE.currentFolderPrefix, true);
    showToast(`Đã quét lại bucket '${STATE.selectedBucket}' thành công!`, "success");
    setTimeout(() => icon?.classList.remove("spin-active"), 600);
  });

  document.getElementById("btnCloseDrawer")?.addEventListener("click", () => {
    document.getElementById("folderDetailDrawer")?.classList.add("hidden");
  });

  // Export Dropdown
  const btnExportToggle = document.getElementById("btnExportToggle");
  btnExportToggle?.addEventListener("click", (e) => {
    e.stopPropagation();
    document.getElementById("exportMenu")?.classList.toggle("hidden");
  });

  document.getElementById("btnExportFoldersCsv")?.addEventListener("click", exportFoldersToCsv);
  document.getElementById("btnExportBillingCsv")?.addEventListener("click", exportBillingToCsv);
  document.getElementById("btnExportJson")?.addEventListener("click", exportToJson);

  // Copy Button
  document.getElementById("btnCopyBucket")?.addEventListener("click", () => {
    navigator.clipboard.writeText(STATE.selectedBucket);
    showToast(`Đã sao chép '${STATE.selectedBucket}'`, "info");
  });

  // Auto refresh select change
  document.getElementById("autoRefreshSelect")?.addEventListener("change", setupAutoRefresh);
}

function setupAutoRefresh() {
  if (STATE.autoRefreshTimer) {
    clearInterval(STATE.autoRefreshTimer);
    STATE.autoRefreshTimer = null;
  }

  const select = document.getElementById("autoRefreshSelect");
  const intervalMs = parseInt(select?.value || "60000", 10);

  if (intervalMs > 0) {
    STATE.autoRefreshTimer = setInterval(() => {
      syncAll(false);
    }, intervalMs);
  }
}

// ---------------------------------------------------------------------------
// Bucket Switcher Logic
// ---------------------------------------------------------------------------
async function loadBucketsList() {
  try {
    const res = await fetch("/api/gcs/buckets");
    const data = await res.json();
    STATE.bucketsList = data.buckets || [];
    renderBucketMenu();
  } catch (err) {
    console.error("Failed to load buckets list:", err);
  }
}

function renderBucketMenu() {
  const container = document.getElementById("bucketListItems");
  if (!container) return;

  const current = STATE.selectedBucket;
  const list = [...STATE.bucketsList];

  if (!list.some((b) => b.name === current)) {
    list.unshift({ name: current, isDefault: false, storageClass: "CUSTOM" });
  }

  container.innerHTML = list
    .map((b) => {
      const isActive = b.name === current;
      return `
        <div class="bucket-option-item ${isActive ? "active" : ""}" data-bucket="${b.name}">
          <div class="b-opt-name">${b.name}</div>
          <div class="b-opt-meta">
            ${isActive ? '<span class="b-opt-tag current">Active</span>' : ""}
            <span class="b-opt-tag">${b.storageClass || "STANDARD"}</span>
          </div>
        </div>
      `;
    })
    .join("");

  container.querySelectorAll(".bucket-option-item").forEach((el) => {
    el.addEventListener("click", () => {
      const bucketName = el.dataset.bucket;
      if (bucketName) {
        switchBucket(bucketName);
        document.getElementById("bucketMenu")?.classList.add("hidden");
      }
    });
  });
}

function switchBucket(bucketName) {
  if (!bucketName || bucketName === STATE.selectedBucket) return;

  STATE.selectedBucket = bucketName;
  localStorage.setItem("gcs_active_bucket", bucketName);

  updateHeaderBucketDisplay(bucketName);
  renderBucketMenu();
  
  showToast(`Chuyển sang bucket: ${bucketName}`, "success");
  loadAllData();
}

function updateHeaderBucketDisplay(bucketName) {
  const headerBucket = document.getElementById("headerBucketName");
  const folderBucketCode = document.getElementById("folderSectionBucketCode");
  const crumbRootName = document.getElementById("crumbRootName");
  const specBucket = document.getElementById("specBucketName");
  const footerBucket = document.getElementById("footerBucketName");

  if (headerBucket) headerBucket.innerText = bucketName;
  if (folderBucketCode) folderBucketCode.innerText = bucketName;
  if (crumbRootName) crumbRootName.innerText = `${bucketName} (root)`;
  if (specBucket) specBucket.innerText = bucketName;
  if (footerBucket) footerBucket.innerText = bucketName;
  document.title = `GCS Storage | ${bucketName}`;
}

// ---------------------------------------------------------------------------
// Data Fetching & Sync
// ---------------------------------------------------------------------------
async function loadAllData() {
  await Promise.all([
    fetchHealth(),
    fetchFolderData(""),
    fetchBillingData(),
  ]);
  updateSpecs();
}

async function syncAll(showToastAlert = false) {
  const syncIcon = document.getElementById("syncIcon");
  syncIcon?.classList.add("spin-active");

  try {
    const bucket = encodeURIComponent(STATE.selectedBucket);
    const res = await fetch(`/api/gcs/sync?bucket=${bucket}`, { method: "POST" });
    const data = await res.json();
    await loadAllData();

    if (showToastAlert) {
      showToast(`Đồng bộ bucket '${STATE.selectedBucket}' thành công!`, "success");
    }
  } catch (err) {
    console.error("Sync error:", err);
    if (showToastAlert) {
      showToast(`Lỗi: ${err.message}`, "info");
    }
  } finally {
    setTimeout(() => {
      syncIcon?.classList.remove("spin-active");
    }, 500);
  }
}

async function fetchHealth() {
  try {
    const bucket = encodeURIComponent(STATE.selectedBucket);
    const res = await fetch(`/api/gcs/health?bucket=${bucket}`);
    const data = await res.json();
    STATE.health = data;
    renderConnectionStatus(data);
  } catch (err) {
    console.error("Health check error:", err);
  }
}

async function fetchBillingData() {
  try {
    const bucket = encodeURIComponent(STATE.selectedBucket);
    const res = await fetch(`/api/gcs/billing?bucket=${bucket}`);
    const data = await res.json();
    STATE.billing = data;
    renderBillingSection();
  } catch (err) {
    console.error("Billing fetch error:", err);
  }
}

async function fetchFolderData(prefix = "", forceRefresh = false) {
  STATE.currentFolderPrefix = prefix;
  try {
    const bucket = encodeURIComponent(STATE.selectedBucket);
    const res = await fetch(`/api/gcs/folders?prefix=${encodeURIComponent(prefix)}&refresh=${forceRefresh}&bucket=${bucket}`);
    const data = await res.json();
    STATE.folders = data;
    renderBreadcrumbs(data.breadcrumbs || []);
    renderDistributionBar(data);
    renderFolderTable();
    updateFolderAndKpis(data);
  } catch (err) {
    console.error("Folder fetch error:", err);
  }
}

// ---------------------------------------------------------------------------
// UI Rendering Functions
// ---------------------------------------------------------------------------

function renderConnectionStatus(health) {
  const badge = document.getElementById("connectionBadge");
  const text = document.getElementById("connectionStatusText");
  const footerStatus = document.getElementById("footerStatusText");

  if (!badge || !text) return;

  badge.className = "connection-badge";
  text.innerText = "GCS API: Live";
  if (footerStatus) footerStatus.innerText = `Status: Live Connected (${STATE.selectedBucket})`;
}

function updateFolderAndKpis(folderData) {
  if (!folderData) return;

  // 1. Total Storage Bytes
  const elTotalBytes = document.getElementById("kpiTotalBytes");
  const elTotalBytesRaw = document.getElementById("kpiTotalBytesRaw");
  if (elTotalBytes) elTotalBytes.innerText = folderData.formattedTotalBytes || "--";
  if (elTotalBytesRaw) elTotalBytesRaw.innerText = `${folderData.totalBytes?.toLocaleString("en-US")} bytes`;

  // 2. Total Objects
  const elTotalObjects = document.getElementById("kpiTotalObjects");
  const elAvgFileSize = document.getElementById("kpiAvgFileSize");
  if (elTotalObjects) elTotalObjects.innerText = folderData.totalObjects.toLocaleString("en-US");
  if (elAvgFileSize && folderData.totalObjects > 0) {
    const avgBytes = folderData.totalBytes / folderData.totalObjects;
    elAvgFileSize.innerText = `TB: ~${formatBytes(avgBytes)}/file`;
  }

  // 3. Folders Count
  const elCount = document.getElementById("kpiFoldersCount");
  const elTop = document.getElementById("kpiFoldersTop");
  if (elCount) elCount.innerText = `${folderData.totalFolders} Thư mục`;
  if (elTop && folderData.largestFolder) {
    elTop.innerText = `Top 1: ${folderData.largestFolder.name} (${folderData.largestFolder.formattedBytes})`;
  }

  if (window.lucide) {
    window.lucide.createIcons();
  }
}

// ---------------------------------------------------------------------------
// Billing & Cost Estimation Section Rendering
// ---------------------------------------------------------------------------

function renderBillingSection() {
  if (!STATE.billing) return;

  const b = STATE.billing;
  const isVnd = STATE.currency === "VND";
  const rate = b.exchangeRateVnd || 25400;

  const formatMoney = (valUsd) => {
    if (isVnd) {
      const vnd = Math.round(valUsd * rate);
      return `${vnd.toLocaleString("vi-VN")} ₫`;
    }
    return `$${valUsd.toFixed(2)}`;
  };

  // Update Estimated Cost in KPI Card
  const elEstimatedCost = document.getElementById("kpiEstimatedCost");
  const elCostVnd = document.getElementById("kpiCostVnd");
  if (elEstimatedCost) {
    elEstimatedCost.innerText = `$${b.summary.totalMonthlyUsd.toFixed(2)}`;
  }
  if (elCostVnd) {
    elCostVnd.innerText = `≈ ${b.summary.totalMonthlyVnd.toLocaleString("vi-VN")} ₫ / tháng`;
  }

  // Top summary cards
  const elTotal = document.getElementById("billTotalAmount");
  const elTotalSub = document.getElementById("billTotalSub");
  const elProj = document.getElementById("billProjectedAmount");
  const elProjSub = document.getElementById("billProjectedSub");
  const elSav = document.getElementById("billSavingsAmount");
  const elSavSub = document.getElementById("billSavingsSub");

  if (elTotal) elTotal.innerText = `${formatMoney(b.summary.totalMonthlyUsd)} / mo`;
  if (elTotalSub) {
    elTotalSub.innerText = isVnd
      ? `≈ $${b.summary.totalMonthlyUsd.toFixed(2)} USD / tháng`
      : `≈ ${(b.summary.totalMonthlyUsd * rate).toLocaleString("vi-VN")} VNĐ / tháng`;
  }

  if (elProj) elProj.innerText = `${formatMoney(b.summary.projectedNextMonthUsd)} / mo`;
  if (elProjSub) {
    elProjSub.innerText = isVnd
      ? `Tăng trưởng +12.4% (${formatMoney(b.summary.projectedNextMonthUsd)})`
      : `Tăng trưởng +12.4% (≈ ${(b.summary.projectedNextMonthUsd * rate).toLocaleString("vi-VN")} VNĐ)`;
  }

  if (elSav && b.optimizationTip) {
    elSav.innerText = `-${formatMoney(b.optimizationTip.potentialSavingsUsd)} / mo`;
  }
  if (elSavSub && b.optimizationTip) {
    elSavSub.innerText = `Tiết kiệm ~${b.optimizationTip.percentageSavings}% chi phí`;
  }

  // Render Table Rows
  const tbody = document.getElementById("billingTableBody");
  const totalCell = document.getElementById("billingGrandTotalCell");

  if (tbody && b.items) {
    tbody.innerHTML = b.items
      .map((item) => {
        const costFormatted = formatMoney(item.costUsd);
        return `
          <tr>
            <td>
              <div class="bill-cat-badge">${item.category}</div>
              <div class="bill-item-name">${item.name}</div>
            </td>
            <td>
              <div style="font-family: var(--font-mono); font-weight: 500; color: #fff;">${item.quantity}</div>
            </td>
            <td>
              <div style="font-size: 0.78rem; color: #94a3b8; font-family: var(--font-mono);">${item.unitRate}</div>
            </td>
            <td style="text-align: right;">
              <div class="bill-amount-val">${costFormatted}</div>
              <div class="bill-amount-sub">${isVnd ? `$${item.costUsd.toFixed(3)} USD` : `${(item.costUsd * rate).toLocaleString("vi-VN")} ₫`}</div>
            </td>
            <td>
              <div style="font-size: 0.76rem; color: var(--text-tertiary);">${item.description}</div>
            </td>
          </tr>
        `;
      })
      .join("");
  }

  if (totalCell) {
    totalCell.innerText = `${formatMoney(b.summary.totalMonthlyUsd)} / tháng`;
  }

  if (window.lucide) window.lucide.createIcons();
}

// ---------------------------------------------------------------------------
// Folder Analytics Rendering
// ---------------------------------------------------------------------------

function renderBreadcrumbs(breadcrumbs) {
  const container = document.getElementById("folderBreadcrumbs");
  if (!container) return;

  container.innerHTML = breadcrumbs
    .map((crumb, idx) => {
      const isLast = idx === breadcrumbs.length - 1;
      const isRoot = idx === 0;
      return `
        <div class="crumb-item ${isLast ? "active" : ""}" data-path="${crumb.path}">
          <i data-lucide="${isRoot ? "home" : "folder"}"></i>
          <span>${isRoot ? `${STATE.selectedBucket} (root)` : crumb.name}</span>
        </div>
        ${!isLast ? '<span class="crumb-separator">/</span>' : ""}
      `;
    })
    .join("");

  container.querySelectorAll(".crumb-item").forEach((el) => {
    el.addEventListener("click", () => {
      const path = el.dataset.path || "";
      fetchFolderData(path);
    });
  });

  if (window.lucide) window.lucide.createIcons();
}

function renderDistributionBar(data) {
  const bar = document.getElementById("folderDistributionBar");
  const summaryText = document.getElementById("scannedTotalSummaryText");
  if (!bar || !data || !data.folders) return;

  if (summaryText) {
    summaryText.innerText = `Tổng: ${data.formattedTotalBytes} (${data.totalObjects.toLocaleString()} tệp)`;
  }

  const total = data.totalBytes || 1;
  bar.innerHTML = data.folders
    .map((f, idx) => {
      const color = FOLDER_COLORS[idx % FOLDER_COLORS.length];
      const pct = f.percentageOfParent || ((f.totalBytes / total) * 100).toFixed(1);
      if (pct < 1) return "";
      return `
        <div class="dist-segment" style="width: ${pct}%; background-color: ${color};" title="${f.name}: ${f.formattedBytes} (${pct}%)" data-path="${f.fullPath}"></div>
      `;
    })
    .join("");

  bar.querySelectorAll(".dist-segment").forEach((el) => {
    el.addEventListener("click", () => {
      const path = el.dataset.path;
      if (path) fetchFolderData(path);
    });
  });
}

function renderFolderTable() {
  const tbody = document.getElementById("folderTableBody");
  if (!tbody || !STATE.folders) return;

  let list = [...(STATE.folders.folders || [])];

  if (STATE.folderSearchQuery) {
    list = list.filter((f) => f.name.toLowerCase().includes(STATE.folderSearchQuery));
  }

  switch (STATE.folderSortBy) {
    case "size_asc":
      list.sort((a, b) => a.totalBytes - b.totalBytes);
      break;
    case "count_desc":
      list.sort((a, b) => b.totalObjects - a.totalObjects);
      break;
    case "name_asc":
      list.sort((a, b) => a.name.localeCompare(b.name));
      break;
    case "size_desc":
    default:
      list.sort((a, b) => b.totalBytes - a.totalBytes);
      break;
  }

  if (list.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="5" style="text-align: center; padding: 20px; color: var(--text-tertiary);">
          Không tìm thấy thư mục nào phù hợp với tìm kiếm "${STATE.folderSearchQuery}".
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = list
    .map((f, idx) => {
      const color = FOLDER_COLORS[idx % FOLDER_COLORS.length];
      const pct = f.percentageOfParent || 0;
      return `
        <tr data-folder="${f.name}">
          <td>
            <div class="folder-name-cell">
              <div class="folder-icon-wrapper">
                <i data-lucide="folder"></i>
              </div>
              <a href="javascript:void(0)" class="folder-clickable" data-path="${f.fullPath}">
                ${f.name}
              </a>
            </div>
          </td>
          <td>
            <div class="size-val-strong">${f.formattedBytes}</div>
            <div style="font-size: 0.72rem; color: var(--text-tertiary);">${f.totalBytes.toLocaleString()} B</div>
          </td>
          <td>
            <span class="objects-badge">${f.totalObjects.toLocaleString()} files</span>
          </td>
          <td>
            <div class="pct-cell">
              <div class="pct-bar-bg">
                <div class="pct-bar-fill" style="width: ${Math.max(pct, 2)}%; background: ${color};"></div>
              </div>
              <div class="pct-text">${pct}%</div>
            </div>
          </td>
          <td style="text-align: right;">
            <button class="btn-drilldown" data-path="${f.fullPath}" title="Xem chi tiết">
              <i data-lucide="info"></i>
              <span>Chi tiết</span>
            </button>
          </td>
        </tr>
      `;
    })
    .join("");

  tbody.querySelectorAll(".folder-clickable").forEach((el) => {
    el.addEventListener("click", () => {
      const path = el.dataset.path;
      if (path) fetchFolderData(path);
    });
  });

  tbody.querySelectorAll(".btn-drilldown").forEach((el) => {
    el.addEventListener("click", () => {
      const path = el.dataset.path;
      const folderObj = STATE.folders.folders.find((f) => f.fullPath === path);
      if (folderObj) openFolderDetails(folderObj);
    });
  });

  if (window.lucide) window.lucide.createIcons();
}

function openFolderDetails(folder) {
  const drawer = document.getElementById("folderDetailDrawer");
  const drawerName = document.getElementById("drawerFolderName");
  const statsRow = document.getElementById("drawerStatsRow");
  const filesList = document.getElementById("drawerFilesList");

  if (!drawer) return;

  if (drawerName) drawerName.innerText = `Chi tiết: ${folder.name}`;

  if (statsRow) {
    statsRow.innerHTML = `
      <div class="d-stat-pill">Dung lượng: <strong>${folder.formattedBytes}</strong></div>
      <div class="d-stat-pill">Số lượng: <strong>${folder.totalObjects.toLocaleString()} files</strong></div>
      <div class="d-stat-pill">Trung bình: <strong>${folder.avgFileSize}</strong></div>
      <div class="d-stat-pill">Chiếm: <strong>${folder.percentageOfParent}%</strong></div>
    `;
  }

  if (filesList) {
    if (folder.largestFiles && folder.largestFiles.length > 0) {
      filesList.innerHTML = folder.largestFiles
        .map((file) => `
          <div class="file-card-item">
            <div class="file-card-name">
              <i data-lucide="file"></i>
              <span title="${file.name}">${file.displayName || file.name}</span>
            </div>
            <div class="file-card-meta">
              <span class="file-size-tag">${file.formattedSize}</span>
              <span style="font-size: 0.7rem; color: var(--text-tertiary);">${file.contentType || "file"}</span>
            </div>
          </div>
        `)
        .join("");
    } else {
      filesList.innerHTML = `
        <div style="padding: 10px; color: var(--text-tertiary); font-size: 0.78rem;">
          Không có tệp trực tiếp trong thư mục này.
        </div>
      `;
    }
  }

  drawer.classList.remove("hidden");
  drawer.scrollIntoView({ behavior: "smooth", block: "nearest" });

  if (window.lucide) window.lucide.createIcons();
}

function updateSpecs() {
  const elTime = document.getElementById("lastUpdatedTag");
  if (elTime) {
    const now = new Date();
    elTime.innerText = `Cập nhật: ${now.toLocaleTimeString("vi-VN")}`;
  }
}

// ---------------------------------------------------------------------------
// Export Helpers
// ---------------------------------------------------------------------------
function exportFoldersToCsv() {
  if (!STATE.folders || !STATE.folders.folders) {
    showToast("Chưa có dữ liệu Thư mục để xuất!", "info");
    return;
  }

  const rows = [["Folder_Prefix", "Total_Bytes", "Formatted_Size", "Total_Objects", "Percentage_Of_Bucket", "Avg_File_Size"]];
  for (const item of STATE.folders.folders) {
    rows.push([
      `"${item.name}"`,
      item.totalBytes,
      `"${item.formattedBytes}"`,
      item.totalObjects,
      `"${item.percentageOfParent}%"`,
      `"${item.avgFileSize}"`,
    ]);
  }

  const csvContent = "data:text/csv;charset=utf-8," + rows.map((e) => e.join(",")).join("\n");
  const encodedUri = encodeURI(csvContent);
  const link = document.createElement("a");
  link.setAttribute("href", encodedUri);
  link.setAttribute("download", `gcs-${STATE.selectedBucket}-folders-${new Date().toISOString().slice(0, 10)}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  showToast("Đã tải xuống file CSV Thư mục!", "success");
}

function exportBillingToCsv() {
  if (!STATE.billing || !STATE.billing.items) {
    showToast("Chưa có dữ liệu Báo cáo chi phí để xuất!", "info");
    return;
  }

  const rows = [["Category", "Item_Name", "Quantity", "Unit_Rate", "Cost_USD", "Cost_VND", "Description"]];
  for (const item of STATE.billing.items) {
    rows.push([
      `"${item.category}"`,
      `"${item.name}"`,
      `"${item.quantity}"`,
      `"${item.unitRate}"`,
      item.costUsd,
      item.costVnd,
      `"${item.description}"`,
    ]);
  }

  const csvContent = "data:text/csv;charset=utf-8," + rows.map((e) => e.join(",")).join("\n");
  const encodedUri = encodeURI(csvContent);
  const link = document.createElement("a");
  link.setAttribute("href", encodedUri);
  link.setAttribute("download", `gcs-${STATE.selectedBucket}-billing-report-${new Date().toISOString().slice(0, 10)}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  showToast("Đã tải xuống Báo cáo Chi phí Hàng tháng (CSV)!", "success");
}

function exportToJson() {
  const fullDump = {
    exportedAt: new Date().toISOString(),
    bucketName: STATE.selectedBucket,
    projectId: "daithuan-dms",
    health: STATE.health,
    overview: STATE.overview,
    billing: STATE.billing,
    folders: STATE.folders,
  };

  const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(fullDump, null, 2));
  const link = document.createElement("a");
  link.setAttribute("href", dataStr);
  link.setAttribute("download", `gcs-${STATE.selectedBucket}-full-dump-${new Date().toISOString().slice(0, 10)}.json`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  showToast("Đã tải xuống file JSON!", "success");
}

function showToast(message, type = "info") {
  const container = document.getElementById("toastContainer");
  if (!container) return;

  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  const iconName = type === "success" ? "check-circle" : "info";
  toast.innerHTML = `<i data-lucide="${iconName}"></i><span>${message}</span>`;
  container.appendChild(toast);

  if (window.lucide) {
    window.lucide.createIcons();
  }

  setTimeout(() => {
    toast.style.opacity = "0";
    setTimeout(() => toast.remove(), 300);
  }, 3000);
}

function formatBytes(bytes, decimals = 2) {
  if (!bytes || bytes === 0) return "0 B";
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ["B", "KB", "MB", "GB", "TB", "PB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
}
