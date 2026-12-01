/**
 * ATELIER VENDÔME - Frontend Reactive Application Logic
 * Integrates with Java HTTP REST Backend (JAVA-P070)
 * Includes seamless fallback to local Atelier client store when opened directly via file://
 */

const API_BASE = '/api';
let isLocalFallback = false;

// Default Master Garments
const DEFAULT_GARMENTS = [
  { category: 'TWO_PIECE_SUIT', displayName: '2-Piece Suit', basePrice: 280.0, standardLeadDays: 14, standardFields: ['Chest', 'Waist', 'Hips', 'Shoulder Width', 'Sleeve Length', 'Jacket Length', 'Inseam'] },
  { category: 'THREE_PIECE_SUIT', displayName: '3-Piece Suit', basePrice: 360.0, standardLeadDays: 18, standardFields: ['Chest', 'Waist', 'Hips', 'Shoulder Width', 'Sleeve Length', 'Jacket Length', 'Vest Length', 'Inseam'] },
  { category: 'TUXEDO', displayName: 'Tuxedo', basePrice: 400.0, standardLeadDays: 21, standardFields: ['Chest', 'Waist', 'Hips', 'Shoulder Width', 'Sleeve Length', 'Jacket Length', 'Lapel Width'] },
  { category: 'DRESS_SHIRT', displayName: 'Dress Shirt', basePrice: 55.0, standardLeadDays: 7, standardFields: ['Collar / Neck', 'Chest', 'Waist', 'Shoulder Width', 'Sleeve Length', 'Shirt Length'] },
  { category: 'TROUSERS', displayName: 'Custom Trousers', basePrice: 75.0, standardLeadDays: 7, standardFields: ['Waist', 'Hips', 'Inseam', 'Outseam', 'Thigh Circumference', 'Bottom Hem Opening'] },
  { category: 'EVENING_DRESS', displayName: 'Evening Dress', basePrice: 220.0, standardLeadDays: 16, standardFields: ['Bust', 'Underbust', 'Waist', 'High Hips', 'Low Hips', 'Waist to Floor', 'Sleeve Length'] },
  { category: 'BLAZER', displayName: 'Casual Blazer', basePrice: 190.0, standardLeadDays: 10, standardFields: ['Chest', 'Waist', 'Shoulder Width', 'Sleeve Length', 'Jacket Length'] },
  { category: 'TRADITIONAL_SHERWANI', displayName: 'Traditional Sherwani / Kurta', basePrice: 260.0, standardLeadDays: 14, standardFields: ['Chest', 'Waist', 'Hips', 'Shoulder Width', 'Sleeve Length', 'Kurta Length', 'Pajama Length'] }
];

// Default Master Tailors
const DEFAULT_TAILORS = [
  { tailorId: 1, name: 'Master Giovanni Rossi', specialty: 'THREE_PIECE_SUIT', specialtyName: '3-Piece Suit', phone: '+1-212-555-7001', email: 'giovanni.rossi@atelier.com', active: true },
  { tailorId: 2, name: 'Madame Claire Dubois', specialty: 'EVENING_DRESS', specialtyName: 'Evening Dress', phone: '+1-212-555-7002', email: 'claire.dubois@atelier.com', active: true },
  { tailorId: 3, name: 'Devraj Patel', specialty: 'TRADITIONAL_SHERWANI', specialtyName: 'Traditional Sherwani', phone: '+1-212-555-7003', email: 'devraj.patel@atelier.com', active: true },
  { tailorId: 4, name: 'Lucas Wright', specialty: 'DRESS_SHIRT', specialtyName: 'Dress Shirt', phone: '+1-212-555-7004', email: 'lucas.wright@atelier.com', active: true }
];

// In-Memory Fallback State (Matches DataSeeder)
let garments = [...DEFAULT_GARMENTS];
let tailors = [...DEFAULT_TAILORS];
let customers = [];
let orders = [];
let fittings = [];
let selectedCustomer = null;

// =============================================================================
// INITIALIZATION
// =============================================================================
document.addEventListener('DOMContentLoaded', () => {
  initClock();
  initNavTabs();
  initDefaultDatePickers();
  loadAllData();
});

function initClock() {
  const clockEl = document.getElementById('systemClock');
  const update = () => {
    const now = new Date();
    clockEl.textContent = 'Local Atelier Time: ' + now.toLocaleString('en-US', {
      weekday: 'short', month: 'short', day: 'numeric',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
    });
  };
  update();
  setInterval(update, 1000);
}

function initNavTabs() {
  const navBtns = document.querySelectorAll('.atelier-nav .nav-btn');
  navBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const tabId = btn.getAttribute('data-tab');
      switchTab(tabId);
    });
  });
}

function switchTab(tabId) {
  document.querySelectorAll('.atelier-nav .nav-btn').forEach(b => {
    b.classList.toggle('active', b.getAttribute('data-tab') === tabId);
  });
  document.querySelectorAll('.tab-pane').forEach(p => {
    p.classList.toggle('active', p.id === 'tab-' + tabId);
  });

  if (tabId === 'dashboard') loadDashboard();
  if (tabId === 'customers') loadCustomers();
  if (tabId === 'orders') loadOrders();
  if (tabId === 'tracking') renderKanban();
  if (tabId === 'fittings') loadFittings();
  if (tabId === 'reports') loadAllReports();
}

function initDefaultDatePickers() {
  const today = new Date();
  const plus10 = new Date(today);
  plus10.setDate(plus10.getDate() + 10);
  const plus2 = new Date(today);
  plus2.setDate(plus2.getDate() + 2);

  const deliveryInput = document.getElementById('orderDeliveryDate');
  if (deliveryInput) deliveryInput.value = plus10.toISOString().split('T')[0];

  const fitDateInput = document.getElementById('fitDate');
  if (fitDateInput) fitDateInput.value = plus2.toISOString().split('T')[0];
}

async function loadAllData() {
  // Test connection to Java server
  try {
    const res = await fetch(`${API_BASE}/garments`, { signal: AbortSignal.timeout(1200) });
    if (res.ok) {
      garments = await res.json();
      isLocalFallback = false;
    } else {
      useLocalFallback();
    }
  } catch (err) {
    useLocalFallback();
  }

  populateGarmentSelects();
  await fetchTailors();
  await loadDashboard();
  await loadCustomers();
  await loadOrders();
  await loadFittings();
}

function useLocalFallback() {
  isLocalFallback = true;
  console.log('Running in Standalone Client Mode (Local Atelier Store)');
  if (customers.length === 0) {
    seedLocalDefaultData();
  }
}

function seedLocalDefaultData() {
  const today = new Date();
  const formatDateStr = (d) => d.toISOString().split('T')[0];

  customers = [
    {
      customerId: 1, fullName: 'Alexander Sterling', phoneNumber: '+1-212-555-0182', email: 'alex.sterling@bespoke.com', address: '742 Fifth Avenue, New York, NY', registrationDate: formatDateStr(today),
      profiles: [
        { profileId: 1, garmentCategory: 'TWO_PIECE_SUIT', garmentName: '2-Piece Suit', unit: 'INCHES', fitPreference: 'SLIM', recordedDate: formatDateStr(today), notes: 'Athletic cut, soft shoulder padding', measurements: { 'Chest': 42.0, 'Waist': 35.5, 'Hips': 41.0, 'Shoulder Width': 18.75, 'Sleeve Length': 25.5, 'Jacket Length': 30.5, 'Inseam': 32.0 } },
        { profileId: 2, garmentCategory: 'DRESS_SHIRT', garmentName: 'Dress Shirt', unit: 'INCHES', fitPreference: 'SLIM', recordedDate: formatDateStr(today), notes: 'Double cuff for cufflinks', measurements: { 'Collar / Neck': 16.5, 'Chest': 42.0, 'Waist': 36.0, 'Shoulder Width': 18.5, 'Sleeve Length': 34.5, 'Shirt Length': 31.0 } }
      ]
    },
    {
      customerId: 2, fullName: 'Lady Evelyn Montgomery', phoneNumber: '+1-212-555-0199', email: 'evelyn.m@heritage.org', address: '104 Park Avenue, New York, NY', registrationDate: formatDateStr(today),
      profiles: [
        { profileId: 3, garmentCategory: 'EVENING_DRESS', garmentName: 'Evening Dress', unit: 'CM', fitPreference: 'REGULAR', recordedDate: formatDateStr(today), notes: 'High slit on left side, silk lining', measurements: { 'Bust': 92.0, 'Underbust': 78.0, 'Waist': 70.0, 'High Hips': 94.0, 'Low Hips': 99.0, 'Waist to Floor': 108.0, 'Sleeve Length': 58.0 } }
      ]
    },
    {
      customerId: 3, fullName: 'Dr. Vikram Malhotra', phoneNumber: '+1-212-555-0214', email: 'vikram.m@nyhealth.edu', address: '55 Central Park West, New York, NY', registrationDate: formatDateStr(today),
      profiles: [
        { profileId: 4, garmentCategory: 'TRADITIONAL_SHERWANI', garmentName: 'Traditional Sherwani / Kurta', unit: 'INCHES', fitPreference: 'REGULAR', recordedDate: formatDateStr(today), notes: 'Mandarin collar gold zari', measurements: { 'Chest': 40.5, 'Waist': 34.0, 'Hips': 40.0, 'Shoulder Width': 18.0, 'Sleeve Length': 25.0, 'Kurta Length': 44.0, 'Pajama Length': 41.5 } }
      ]
    },
    {
      customerId: 4, fullName: 'Charlotte Hayes', phoneNumber: '+1-212-555-0322', email: 'charlotte.hayes@couture.com', address: '18 Greenwich St, New York, NY', registrationDate: formatDateStr(today),
      profiles: []
    }
  ];

  const due1 = new Date(today); due1.setDate(due1.getDate() + 10);
  const due2 = new Date(today); due2.setDate(due2.getDate() + 6);
  const due3 = new Date(today); due3.setDate(due3.getDate() + 12);
  const due4 = new Date(today); due4.setDate(due4.getDate() + 2);

  orders = [
    {
      orderId: 1, customerId: 1, customerName: 'Alexander Sterling', customerPhone: '+1-212-555-0182', orderDate: formatDateStr(today), expectedDeliveryDate: formatDateStr(due1),
      currentStage: 'CUTTING', stageDisplayName: 'Cutting', allowedNextStages: ['STITCHING', 'CANCELLED'], rushOrder: false, rushSurcharge: 0.0,
      subtotal: 550.0, taxRate: 0.08, taxAmount: 44.0, discountAmount: 20.0, totalAmount: 574.0, advancePaid: 250.0, balanceDue: 324.0, notes: 'London conference bespoke suit',
      items: [
        { itemId: 1, garmentCategory: 'TWO_PIECE_SUIT', garmentName: '2-Piece Suit', quantity: 1, fabricSource: 'STORE_PREMIUM', fabricDescription: 'Italian Wool Super 130s Navy', unitBasePrice: 280.0, fabricCostPerUnit: 60.0, unitAlterationsCost: 50.0, unitPrice: 390.0, itemTotal: 390.0, alterations: [{ alterationId: 1, description: 'Taper trousers hem opening', cost: 20.0 }, { alterationId: 2, description: 'Silk lapel pick-stitching', cost: 30.0 }] },
        { itemId: 2, garmentCategory: 'DRESS_SHIRT', garmentName: 'Dress Shirt', quantity: 2, fabricSource: 'STORE_STANDARD', fabricDescription: 'Egyptian Cotton White Twill', unitBasePrice: 55.0, fabricCostPerUnit: 20.0, unitAlterationsCost: 15.0, unitPrice: 90.0, itemTotal: 180.0, alterations: [{ alterationId: 3, description: 'Monogram initials A.S. on cuff', cost: 15.0 }] }
      ],
      stageHistories: [
        { historyId: 1, fromStageName: 'Initial Placement', toStageName: 'Measurements Taken', formattedTime: 'Nov 13, 2026 10:00', changedBy: 'Order Placement Desk', notes: 'Initial requirements recorded' },
        { historyId: 2, fromStageName: 'Measurements Taken', toStageName: 'Cutting', formattedTime: 'Nov 13, 2026 14:30', changedBy: 'Master Giovanni Rossi', notes: 'Chalk pattern prepared and cloth cut' }
      ]
    },
    {
      orderId: 2, customerId: 2, customerName: 'Lady Evelyn Montgomery', customerPhone: '+1-212-555-0199', orderDate: formatDateStr(today), expectedDeliveryDate: formatDateStr(due2),
      currentStage: 'FITTING', stageDisplayName: 'Fitting', allowedNextStages: ['STITCHING', 'READY_FOR_DELIVERY', 'CANCELLED'], rushOrder: false, rushSurcharge: 0.0,
      subtotal: 420.0, taxRate: 0.08, taxAmount: 33.6, discountAmount: 0.0, totalAmount: 453.6, advancePaid: 200.0, balanceDue: 253.6, notes: 'Metropolitan Opera Gala',
      items: [
        { itemId: 3, garmentCategory: 'EVENING_DRESS', garmentName: 'Evening Dress', quantity: 1, fabricSource: 'STORE_LUXURY', fabricDescription: 'Emerald Green Silk Charmeuse', unitBasePrice: 220.0, fabricCostPerUnit: 120.0, unitAlterationsCost: 80.0, unitPrice: 420.0, itemTotal: 420.0, alterations: [{ alterationId: 4, description: 'Shorten train 3 inches', cost: 35.0 }, { alterationId: 5, description: 'Reinforce corset boning', cost: 45.0 }] }
      ],
      stageHistories: [
        { historyId: 3, fromStageName: 'Initial Placement', toStageName: 'Measurements Taken', formattedTime: 'Nov 12, 2026 11:00', changedBy: 'Order Desk', notes: 'Order placed' },
        { historyId: 4, fromStageName: 'Measurements Taken', toStageName: 'Cutting', formattedTime: 'Nov 12, 2026 15:00', changedBy: 'Madame Claire Dubois', notes: 'Silk shears cut' },
        { historyId: 5, fromStageName: 'Cutting', toStageName: 'Stitching', formattedTime: 'Nov 13, 2026 09:30', changedBy: 'Seamstress Anna', notes: 'Basting assembly' },
        { historyId: 6, fromStageName: 'Stitching', toStageName: 'Fitting', formattedTime: 'Nov 13, 2026 16:00', changedBy: 'Madame Claire Dubois', notes: 'Prepared on mannequin for basting fitting' }
      ]
    },
    {
      orderId: 3, customerId: 3, customerName: 'Dr. Vikram Malhotra', customerPhone: '+1-212-555-0214', orderDate: formatDateStr(today), expectedDeliveryDate: formatDateStr(due3),
      currentStage: 'STITCHING', stageDisplayName: 'Stitching', allowedNextStages: ['FITTING', 'READY_FOR_DELIVERY', 'CANCELLED'], rushOrder: false, rushSurcharge: 0.0,
      subtotal: 360.0, taxRate: 0.08, taxAmount: 28.8, discountAmount: 0.0, totalAmount: 388.8, advancePaid: 200.0, balanceDue: 188.8, notes: 'Family wedding celebration',
      items: [
        { itemId: 4, garmentCategory: 'TRADITIONAL_SHERWANI', garmentName: 'Traditional Sherwani / Kurta', quantity: 1, fabricSource: 'STORE_PREMIUM', fabricDescription: 'Raw Silk Brocade Champagne', unitBasePrice: 260.0, fabricCostPerUnit: 75.0, unitAlterationsCost: 25.0, unitPrice: 360.0, itemTotal: 360.0, alterations: [{ alterationId: 6, description: 'Attach antique brass buttons', cost: 25.0 }] }
      ],
      stageHistories: [
        { historyId: 7, fromStageName: 'Cutting', toStageName: 'Stitching', formattedTime: 'Nov 13, 2026 11:00', changedBy: 'Devraj Patel', notes: 'Placket embroidery being assembled' }
      ]
    },
    {
      orderId: 4, customerId: 4, customerName: 'Charlotte Hayes', customerPhone: '+1-212-555-0322', orderDate: formatDateStr(today), expectedDeliveryDate: formatDateStr(due4),
      currentStage: 'READY_FOR_DELIVERY', stageDisplayName: 'Ready for Delivery', allowedNextStages: ['DELIVERED', 'FITTING', 'STITCHING'], rushOrder: true, rushSurcharge: 49.0,
      subtotal: 245.0, taxRate: 0.08, taxAmount: 23.52, discountAmount: 0.0, totalAmount: 317.52, advancePaid: 150.0, balanceDue: 167.52, notes: 'Opera Premiere VIP dress',
      items: [
        { itemId: 5, garmentCategory: 'EVENING_DRESS', garmentName: 'Evening Dress', quantity: 1, fabricSource: 'CUSTOMER_PROVIDED', fabricDescription: 'Midnight Blue Velvet', unitBasePrice: 220.0, fabricCostPerUnit: 0.0, unitAlterationsCost: 25.0, unitPrice: 245.0, itemTotal: 245.0, alterations: [{ alterationId: 7, description: 'Hem adjustment for heels', cost: 25.0 }] }
      ],
      stageHistories: [
        { historyId: 8, fromStageName: 'Fitting', toStageName: 'Ready for Delivery', formattedTime: 'Nov 13, 2026 14:00', changedBy: 'Madame Claire Dubois', notes: 'Steam pressed in garment bag' }
      ]
    }
  ];

  const apt1Date = new Date(today); apt1Date.setDate(apt1Date.getDate() + 1);
  const apt2Date = new Date(today); apt2Date.setDate(apt2Date.getDate() + 2);

  fittings = [
    { appointmentId: 1, orderId: 2, customerId: 2, customerName: 'Lady Evelyn Montgomery', tailorId: 2, tailorName: 'Madame Claire Dubois', date: formatDateStr(apt1Date), timeSlot: '10:00 - 10:45', startTime: `${formatDateStr(apt1Date)}T10:00`, endTime: `${formatDateStr(apt1Date)}T10:45`, fittingStage: 'FIRST_BASTING', status: 'SCHEDULED', notes: 'Pin waist drape & verify hemlines' },
    { appointmentId: 2, orderId: 1, customerId: 1, customerName: 'Alexander Sterling', tailorId: 1, tailorName: 'Master Giovanni Rossi', date: formatDateStr(apt1Date), timeSlot: '11:00 - 11:45', startTime: `${formatDateStr(apt1Date)}T11:00`, endTime: `${formatDateStr(apt1Date)}T11:45`, fittingStage: 'FIRST_BASTING', status: 'SCHEDULED', notes: 'Suit chest drape & sleeve pitch' },
    { appointmentId: 3, orderId: 3, customerId: 3, customerName: 'Dr. Vikram Malhotra', tailorId: 3, tailorName: 'Devraj Patel', date: formatDateStr(apt2Date), timeSlot: '14:30 - 15:15', startTime: `${formatDateStr(apt2Date)}T14:30`, endTime: `${formatDateStr(apt2Date)}T15:15`, fittingStage: 'SECOND_FITTING', status: 'SCHEDULED', notes: 'Collar snugness & sitting comfort' }
  ];
}

// =============================================================================
// API FETCHERS / HANDLERS
// =============================================================================

async function fetchTailors() {
  if (isLocalFallback) {
    tailors = [...DEFAULT_TAILORS];
    renderTailorCards();
    populateTailorSelects();
    return;
  }
  try {
    const res = await fetch(`${API_BASE}/tailors`);
    tailors = await res.json();
    renderTailorCards();
    populateTailorSelects();
  } catch (e) {
    tailors = [...DEFAULT_TAILORS];
    renderTailorCards();
    populateTailorSelects();
  }
}

async function loadDashboard() {
  if (isLocalFallback) {
    const active = orders.filter(o => o.currentStage !== 'DELIVERED' && o.currentStage !== 'CANCELLED');
    const totalRev = orders.reduce((sum, o) => sum + o.totalAmount, 0);
    const balanceDue = active.reduce((sum, o) => sum + o.balanceDue, 0);
    const stageCounts = {};
    orders.forEach(o => { stageCounts[o.currentStage] = (stageCounts[o.currentStage] || 0) + 1; });

    document.getElementById('kpiActiveOrders').textContent = active.length;
    document.getElementById('kpiTotalOrders').textContent = `${orders.length} total orders placed`;
    document.getElementById('kpiUpcomingFittings').textContent = fittings.filter(f => f.status === 'SCHEDULED').length;
    document.getElementById('kpiGrossRevenue').textContent = formatCurrency(totalRev);
    document.getElementById('kpiPendingBalance').textContent = 'Pending balance: ' + formatCurrency(balanceDue);
    document.getElementById('kpiTotalCustomers').textContent = customers.length;

    renderDashboardStagePipeline(stageCounts);
    renderDashboardPendingOrders(active);
    renderDashboardUpcomingFittings(fittings.filter(f => f.status === 'SCHEDULED'));
    return;
  }

  try {
    const res = await fetch(`${API_BASE}/dashboard`);
    const data = await res.json();

    document.getElementById('kpiActiveOrders').textContent = data.activePendingOrders ?? 0;
    document.getElementById('kpiTotalOrders').textContent = (data.totalOrders ?? 0) + ' total orders placed';
    document.getElementById('kpiUpcomingFittings').textContent = data.upcomingFittings ?? 0;
    document.getElementById('kpiGrossRevenue').textContent = formatCurrency(data.totalRevenue ?? 0);
    document.getElementById('kpiPendingBalance').textContent = 'Pending balance: ' + formatCurrency(data.totalBalanceDue ?? 0);
    document.getElementById('kpiTotalCustomers').textContent = data.totalCustomers ?? 0;

    renderDashboardStagePipeline(data.stageCounts || {});
    loadDashboardPendingOrders();
    loadDashboardUpcomingFittings();
  } catch (e) {
    useLocalFallback();
    loadDashboard();
  }
}

function renderDashboardStagePipeline(stageCounts) {
  const container = document.getElementById('dashboardStagePipeline');
  container.innerHTML = '';

  const stages = [
    { key: 'MEASUREMENTS_TAKEN', name: '1. Measurements Taken', icon: '&#128207;' },
    { key: 'CUTTING', name: '2. Cutting', icon: '&#9986;' },
    { key: 'STITCHING', name: '3. Stitching', icon: '&#9874;' },
    { key: 'FITTING', name: '4. Fitting', icon: '&#9749;' },
    { key: 'READY_FOR_DELIVERY', name: '5. Ready for Delivery', icon: '&#128084;' },
    { key: 'DELIVERED', name: '6. Delivered', icon: '&#10004;' }
  ];

  stages.forEach(s => {
    const count = stageCounts[s.key] || 0;
    const div = document.createElement('div');
    div.className = 'stage-block';
    div.innerHTML = `
      <div class="stage-block-header">
        <span>${s.name}</span>
        <span>${s.icon}</span>
      </div>
      <div class="stage-block-count">${count} <span style="font-size:11px;font-weight:400;color:var(--text-muted)">garment(s)</span></div>
    `;
    container.appendChild(div);
  });
}

function renderDashboardPendingOrders(list) {
  const tbody = document.getElementById('dashboardPendingTable');
  if (!list || list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted">No pending orders.</td></tr>';
    return;
  }
  tbody.innerHTML = list.slice(0, 5).map(o => `
    <tr>
      <td><strong class="gold-text">#${o.orderId}</strong></td>
      <td>${escapeHtml(o.customerName)}</td>
      <td>${formatGarmentSummary(o.items)}</td>
      <td>${getStagePill(o.currentStage, o.stageDisplayName)}</td>
      <td>${formatDate(o.expectedDeliveryDate)}</td>
      <td class="gold-text">${formatCurrency(o.balanceDue)}</td>
      <td>
        <button class="btn btn-secondary btn-sm" onclick="openTransitionModal(${o.orderId})">Advance &rarr;</button>
      </td>
    </tr>
  `).join('');
}

function renderDashboardUpcomingFittings(list) {
  const container = document.getElementById('dashboardFittingsList');
  if (!list || list.length === 0) {
    container.innerHTML = '<div class="text-center text-muted py-4">No upcoming fittings scheduled.</div>';
    return;
  }
  container.innerHTML = list.slice(0, 4).map(f => `
    <div class="item-row-card" style="margin-bottom: 8px;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 4px;">
        <strong class="gold-text">${escapeHtml(f.tailorName)}</strong>
        <span class="meta-pill" style="color:var(--gold-primary)">${escapeHtml(f.timeSlot)}</span>
      </div>
      <div style="font-size: 13px; color: var(--text-main);">
        Client: <strong>${escapeHtml(f.customerName)}</strong> (Order #${f.orderId})
      </div>
      <div style="font-size: 11px; color: var(--text-dim); margin-top: 2px;">
        Stage: ${escapeHtml(f.fittingStage)} ${f.notes ? ' &bull; ' + escapeHtml(f.notes) : ''}
      </div>
    </div>
  `).join('');
}

async function loadDashboardPendingOrders() {
  try {
    const res = await fetch(`${API_BASE}/reports/pending-orders`);
    const data = await res.json();
    renderDashboardPendingOrders(data.orders || []);
  } catch (e) {
    const active = orders.filter(o => o.currentStage !== 'DELIVERED' && o.currentStage !== 'CANCELLED');
    renderDashboardPendingOrders(active);
  }
}

async function loadDashboardUpcomingFittings() {
  try {
    const res = await fetch(`${API_BASE}/reports/upcoming-fittings`);
    const data = await res.json();
    renderDashboardUpcomingFittings(data.appointments || []);
  } catch (e) {
    renderDashboardUpcomingFittings(fittings.filter(f => f.status === 'SCHEDULED'));
  }
}

// =============================================================================
// CUSTOMERS & MEASUREMENTS
// =============================================================================

async function loadCustomers() {
  const tbody = document.getElementById('customersTableBody');
  const badge = document.getElementById('clientCountBadge');

  if (isLocalFallback) {
    badge.textContent = `${customers.length} Client(s)`;
    populateCustomerSelects();
    renderCustomersTable(customers);
    return;
  }

  try {
    const res = await fetch(`${API_BASE}/customers`);
    customers = await res.json();
    badge.textContent = `${customers.length} Client(s)`;
    populateCustomerSelects();
    renderCustomersTable(customers);
  } catch (e) {
    renderCustomersTable(customers);
  }
}

function renderCustomersTable(list) {
  const tbody = document.getElementById('customersTableBody');
  if (list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted">No clients registered. Click "+ Register New Client" to start.</td></tr>';
    return;
  }

  tbody.innerHTML = list.map(c => `
    <tr>
      <td><strong>#${c.customerId}</strong></td>
      <td><strong>${escapeHtml(c.fullName)}</strong></td>
      <td>${escapeHtml(c.phoneNumber)}</td>
      <td>${escapeHtml(c.email || '-')}</td>
      <td style="max-width: 180px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(c.address || '-')}</td>
      <td>
        <span class="card-badge gold-badge">${c.profiles ? c.profiles.length : 0} Profile(s)</span>
      </td>
      <td>
        <div style="display:flex; gap:6px;">
          <button class="btn btn-secondary btn-sm" onclick="showClientMeasurements(${c.customerId})">&#128207; View</button>
          <button class="btn btn-gold btn-sm" onclick="openMeasurementsModal(${c.customerId})">+ Metric</button>
        </div>
      </td>
    </tr>
  `).join('');
}

function filterCustomers() {
  const query = document.getElementById('customerSearchInput').value.toLowerCase();
  const rows = document.querySelectorAll('#customersTableBody tr');
  rows.forEach(r => {
    const text = r.textContent.toLowerCase();
    r.style.display = text.includes(query) ? '' : 'none';
  });
}

function showClientMeasurements(customerId) {
  const client = customers.find(c => c.customerId === customerId);
  if (!client) return;
  selectedCustomer = client;

  document.getElementById('selectedClientBadge').textContent = client.fullName;
  const container = document.getElementById('clientDetailBody');

  const profiles = client.profiles || [];
  if (profiles.length === 0) {
    container.innerHTML = `
      <div class="placeholder-state">
        <span class="placeholder-icon">&#128207;</span>
        <h4>No measurement records for ${escapeHtml(client.fullName)}</h4>
        <p>Record tailored dimensions for suits, shirts, or evening wear.</p>
        <button class="btn btn-gold btn-sm mt-3" onclick="openMeasurementsModal(${client.customerId})">+ Record Measurements</button>
      </div>
    `;
    return;
  }

  container.innerHTML = `
    <div style="margin-bottom: 16px; display:flex; justify-content:space-between; align-items:center;">
      <div>
        <h4 style="font-size:16px; color:var(--text-main);">${escapeHtml(client.fullName)}</h4>
        <div style="font-size:12px; color:var(--text-muted)">${escapeHtml(client.phoneNumber)} &bull; ${escapeHtml(client.email || 'No email')}</div>
      </div>
      <button class="btn btn-gold btn-sm" onclick="openMeasurementsModal(${client.customerId})">+ Add Category</button>
    </div>
  ` + profiles.map(p => {
    const dims = p.measurements || {};
    const dimKeys = Object.keys(dims);
    return `
      <div class="measurement-profile-card">
        <div class="profile-card-header">
          <div class="profile-garment-title">${escapeHtml(p.garmentName || p.garmentCategory)}</div>
          <div class="profile-meta-pills">
            <span class="meta-pill">Fit: <strong>${escapeHtml(p.fitPreference)}</strong></span>
            <span class="meta-pill">Unit: <strong>${escapeHtml(p.unit)}</strong></span>
            <span class="meta-pill">Recorded: <strong>${escapeHtml(p.recordedDate)}</strong></span>
          </div>
        </div>
        <div class="dimensions-grid">
          ${dimKeys.map(k => `
            <div class="dimension-item">
              <div class="dimension-name">${escapeHtml(k)}</div>
              <div class="dimension-val">${dims[k]} <span style="font-size:10px; color:var(--text-dim);">${p.unit.toLowerCase()}</span></div>
            </div>
          `).join('')}
        </div>
        ${p.notes ? `<div style="font-size:11px; color:var(--text-dim); margin-top:10px; font-style:italic;">Notes: ${escapeHtml(p.notes)}</div>` : ''}
      </div>
    `;
  }).join('');
}

// =============================================================================
// BESPOKE ORDERS
// =============================================================================

async function loadOrders() {
  const badge = document.getElementById('orderCountBadge');

  if (isLocalFallback) {
    badge.textContent = `${orders.length} Order(s)`;
    renderKanban();
    renderOrdersTable(orders);
    return;
  }

  try {
    const res = await fetch(`${API_BASE}/orders`);
    orders = await res.json();
    badge.textContent = `${orders.length} Order(s)`;
    renderKanban();
    renderOrdersTable(orders);
  } catch (e) {
    badge.textContent = `${orders.length} Order(s)`;
    renderKanban();
    renderOrdersTable(orders);
  }
}

function renderOrdersTable(list) {
  const tbody = document.getElementById('ordersTableBody');
  if (list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="11" class="text-center text-muted">No tailoring orders found. Click "+ New Bespoke Order" to create one.</td></tr>';
    return;
  }

  tbody.innerHTML = list.map(o => `
    <tr>
      <td><strong class="gold-text">#${o.orderId}</strong></td>
      <td>
        <strong>${escapeHtml(o.customerName)}</strong>
        <div style="font-size:11px; color:var(--text-dim)">${escapeHtml(o.customerPhone || '')}</div>
      </td>
      <td>
        <div>${formatGarmentSummary(o.items)}</div>
        <div style="font-size:11px; color:var(--text-dim);">${o.items ? o.items.length : 0} line item(s) &bull; ${countAlterations(o.items)} alteration(s)</div>
      </td>
      <td>${getStagePill(o.currentStage, o.stageDisplayName)}</td>
      <td>
        <div>${formatDate(o.expectedDeliveryDate)}</div>
        ${getUrgencyBadge(o.expectedDeliveryDate, o.currentStage)}
      </td>
      <td>${formatCurrency(o.subtotal)}</td>
      <td style="color:var(--text-dim);">${formatCurrency(o.taxAmount)}</td>
      <td><strong>${formatCurrency(o.totalAmount)}</strong></td>
      <td style="color:#34D399;">${formatCurrency(o.advancePaid)}</td>
      <td class="gold-text"><strong>${formatCurrency(o.balanceDue)}</strong></td>
      <td>
        <div style="display:flex; gap:6px;">
          <button class="btn btn-secondary btn-sm" onclick="viewOrderDossier(${o.orderId})">&#128196; Dossier</button>
          ${o.currentStage !== 'DELIVERED' && o.currentStage !== 'CANCELLED' ? `
            <button class="btn btn-gold btn-sm" onclick="openTransitionModal(${o.orderId})">&#9874; Advance</button>
          ` : ''}
          ${o.balanceDue > 0 ? `
            <button class="btn btn-secondary btn-sm" onclick="openPaymentModal(${o.orderId}, ${o.balanceDue})">&#128176; Pay</button>
          ` : ''}
        </div>
      </td>
    </tr>
  `).join('');
}

function filterOrders() {
  const stage = document.getElementById('orderStageFilter').value;
  if (stage === 'ALL') {
    renderOrdersTable(orders);
  } else {
    const filtered = orders.filter(o => o.currentStage === stage);
    renderOrdersTable(filtered);
  }
}

function renderKanban() {
  const board = document.getElementById('kanbanBoard');
  if (!board) return;

  const cols = [
    { stage: 'MEASUREMENTS_TAKEN', name: '1. Measurements Taken', color: 'var(--status-measure)' },
    { stage: 'CUTTING', name: '2. Cutting', color: 'var(--status-cutting)' },
    { stage: 'STITCHING', name: '3. Stitching', color: 'var(--status-stitching)' },
    { stage: 'FITTING', name: '4. Fitting', color: 'var(--status-fitting)' },
    { stage: 'READY_FOR_DELIVERY', name: '5. Ready for Delivery', color: 'var(--status-ready)' },
    { stage: 'DELIVERED', name: '6. Delivered', color: 'var(--status-delivered)' }
  ];

  board.innerHTML = cols.map(col => {
    const colOrders = orders.filter(o => o.currentStage === col.stage);
    return `
      <div class="kanban-col">
        <div class="kanban-header">
          <span class="kanban-title" style="border-left: 3px solid ${col.color}; padding-left: 8px;">${col.name}</span>
          <span class="kanban-badge">${colOrders.length}</span>
        </div>
        <div class="kanban-cards-container">
          ${colOrders.length === 0 ? '<div style="font-size:12px; color:var(--text-dim); text-align:center; padding: 20px 0;">No orders in this stage</div>' : ''}
          ${colOrders.map(o => `
            <div class="kanban-card">
              <div class="kanban-card-top">
                <span class="order-ref">Order #${o.orderId}</span>
                ${o.rushOrder ? '<span class="status-pill status-cutting" style="font-size:9px; padding:2px 6px;">RUSH</span>' : ''}
              </div>
              <div class="kanban-client">${escapeHtml(o.customerName)}</div>
              <div class="kanban-garment">${formatGarmentSummary(o.items)}</div>
              <div class="kanban-footer">
                <span class="kanban-due">&#9201; Due ${formatDate(o.expectedDeliveryDate)}</span>
                ${col.stage !== 'DELIVERED' ? `
                  <button class="btn btn-secondary btn-sm" style="padding: 4px 8px; font-size:11px;" onclick="openTransitionModal(${o.orderId})">Next &rarr;</button>
                ` : '<span style="color:#10B981; font-size:11px; font-weight:600;">Complete</span>'}
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }).join('');
}

// =============================================================================
// FITTING APPOINTMENTS & OVERLAP DETECTION
// =============================================================================

async function loadFittings() {
  const tbody = document.getElementById('fittingsTableBody');
  if (isLocalFallback) {
    renderFittingsTable(fittings);
    return;
  }
  try {
    const res = await fetch(`${API_BASE}/fittings`);
    fittings = await res.json();
    renderFittingsTable(fittings);
  } catch (e) {
    renderFittingsTable(fittings);
  }
}

function renderFittingsTable(list) {
  const tbody = document.getElementById('fittingsTableBody');
  if (list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="10" class="text-center text-muted">No appointments scheduled. Click "+ Schedule Fitting" to book.</td></tr>';
    return;
  }

  tbody.innerHTML = list.map(f => `
    <tr>
      <td><strong>#${f.appointmentId}</strong></td>
      <td>${formatDate(f.date)}</td>
      <td><span class="meta-pill" style="color:var(--gold-primary)">${escapeHtml(f.timeSlot)}</span></td>
      <td><strong>${escapeHtml(f.tailorName)}</strong></td>
      <td>${escapeHtml(f.customerName)}</td>
      <td><strong class="gold-text">#${f.orderId}</strong></td>
      <td>${escapeHtml(f.fittingStage)}</td>
      <td>
        <span class="status-pill ${f.status === 'SCHEDULED' ? 'status-fitting' : (f.status === 'COMPLETED' ? 'status-ready' : 'status-cancelled')}">
          ${escapeHtml(f.status)}
        </span>
      </td>
      <td style="max-width:160px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(f.notes || '-')}</td>
      <td>
        ${f.status === 'SCHEDULED' ? `
          <div style="display:flex; gap:6px;">
            <button class="btn btn-secondary btn-sm" onclick="updateFittingStatus(${f.appointmentId}, 'COMPLETED')">&#10004; Complete</button>
            <button class="btn btn-outline-danger btn-sm" onclick="updateFittingStatus(${f.appointmentId}, 'CANCELLED')">&times; Cancel</button>
          </div>
        ` : '<span style="color:var(--text-dim); font-size:11px;">Archived</span>'}
      </td>
    </tr>
  `).join('');
}

function renderTailorCards() {
  const container = document.getElementById('tailorsListGrid');
  if (!container) return;
  container.innerHTML = tailors.map(t => {
    const initials = t.name.split(' ').map(n => n[0]).join('').substring(0, 2);
    return `
      <div class="tailor-card">
        <div class="tailor-avatar">${initials}</div>
        <div class="tailor-details">
          <h4>${escapeHtml(t.name)}</h4>
          <div class="tailor-specialty">&#9986; Specialty: ${escapeHtml(t.specialtyName || t.specialty)}</div>
          <div class="tailor-contact">&#9742; ${escapeHtml(t.phone)} &bull; ${escapeHtml(t.email || '')}</div>
        </div>
      </div>
    `;
  }).join('');
}

async function checkTailorAvailability() {
  const tailorId = parseInt(document.getElementById('fitTailorSelect').value);
  const date = document.getElementById('fitDate').value;
  const pillsContainer = document.getElementById('availableSlotsPills');

  if (!tailorId || !date) return;

  if (isLocalFallback) {
    const dayFittings = fittings.filter(f => f.tailorId === tailorId && f.date === date && f.status === 'SCHEDULED');
    const allSlots = ['09:00', '09:45', '10:30', '11:15', '14:00', '14:45', '15:30', '16:15', '17:00'];
    const openSlots = allSlots.filter(s => !dayFittings.some(f => f.timeSlot && f.timeSlot.startsWith(s)));

    pillsContainer.innerHTML = openSlots.map(s => `
      <button type="button" class="btn btn-secondary btn-sm" style="margin:2px;" onclick="selectSlot('${s}')">${s}</button>
    `).join('');
    return;
  }

  try {
    pillsContainer.innerHTML = 'Checking available slots...';
    const res = await fetch(`${API_BASE}/fittings/available-slots?tailorId=${tailorId}&date=${date}`);
    const data = await res.json();
    const slots = data.slots || [];

    if (slots.length === 0) {
      pillsContainer.innerHTML = '<span style="color:#F87171;">Fully booked for this date. Choose another date.</span>';
      return;
    }

    pillsContainer.innerHTML = slots.map(s => `
      <button type="button" class="btn btn-secondary btn-sm" style="margin:2px;" onclick="selectSlot('${s}')">${s}</button>
    `).join('');
  } catch (e) {
    pillsContainer.innerHTML = '<span style="color:var(--text-dim);">Select time below</span>';
  }
}

function selectSlot(timeStr) {
  document.getElementById('fitTime').value = timeStr;
  showToast(`Selected time slot: ${timeStr}`, 'info');
}

async function updateFittingStatus(aptId, status) {
  if (isLocalFallback) {
    const apt = fittings.find(f => f.appointmentId === aptId);
    if (apt) apt.status = status;
    showToast(`Appointment #${aptId} marked as ${status}`, 'success');
    loadFittings();
    loadDashboard();
    return;
  }

  try {
    const res = await fetch(`${API_BASE}/fittings/${aptId}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status })
    });
    const result = await res.json();
    showToast(result.message || 'Status updated', 'success');
    loadFittings();
    loadDashboard();
  } catch (e) {
    showToast('Failed to update fitting', 'error');
  }
}

/**
 * DEMONSTRATION OF REQ 3: OVERLAP PREVENTION
 * Demonstrates the collision detection engine and displays the glowing red alert modal.
 */
async function triggerTestCollisionDemo() {
  const tailor = tailors[0];
  const order = orders[0];
  const customer = customers[0];

  const testDate = new Date();
  testDate.setDate(testDate.getDate() + 3);
  const dateStr = testDate.toISOString().split('T')[0];

  showToast(`Testing collision prevention for ${tailor.name}...`, 'info');

  if (isLocalFallback) {
    // 1. Add base appointment: 14:00 - 14:45
    const apt1 = {
      appointmentId: fittings.length + 1, orderId: order.orderId, customerId: customer.customerId,
      customerName: customer.fullName, tailorId: tailor.tailorId, tailorName: tailor.name,
      date: dateStr, timeSlot: '14:00 - 14:45', startTime: `${dateStr}T14:00`, endTime: `${dateStr}T14:45`,
      fittingStage: 'FIRST_BASTING', status: 'SCHEDULED', notes: 'Base Demonstration Slot'
    };
    fittings.push(apt1);

    // 2. Collision detection logic (A_start < B_end && B_start < A_end)
    const reqStart = `${dateStr}T14:30`;
    const reqEnd = `${dateStr}T15:15`;

    const conflict = fittings.find(f => f.tailorId === tailor.tailorId && f.status === 'SCHEDULED' && (f.startTime < reqEnd && reqStart < f.endTime));

    if (conflict) {
      document.getElementById('collisionAlertMessage').textContent =
        `Fitting collision detected for Tailor '${tailor.name}' (ID #${tailor.tailorId}): Requested [${dateStr} 14:30 - 15:15] conflicts with existing Appointment #${conflict.appointmentId}.`;
      document.getElementById('collisionDetailsBox').innerHTML = `
        <div><strong>Assigned Master Tailor:</strong> ${escapeHtml(tailor.name)} (#${tailor.tailorId})</div>
        <div><strong>Requested Interval:</strong> ${dateStr} 14:30 - 15:15 (45 mins)</div>
        <div><strong>Conflicting Appointment:</strong> #${conflict.appointmentId} (${conflict.timeSlot})</div>
      `;
      openModal('collisionAlertModal');
      loadFittings();
    }
    return;
  }

  try {
    await fetch(`${API_BASE}/fittings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderId: order.orderId, customerId: customer.customerId, tailorId: tailor.tailorId,
        date: dateStr, startTime: '14:00', durationMinutes: 45, fittingStage: 'FIRST_BASTING', notes: 'Collision Demonstration Base'
      })
    });

    const res2 = await fetch(`${API_BASE}/fittings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderId: order.orderId, customerId: customer.customerId, tailorId: tailor.tailorId,
        date: dateStr, startTime: '14:30', durationMinutes: 45, fittingStage: 'SECOND_FITTING', notes: 'Conflicting Booking'
      })
    });

    const collisionResult = await res2.json();
    if (res2.status === 409) {
      document.getElementById('collisionAlertMessage').textContent = collisionResult.message || 'Time overlap detected.';
      document.getElementById('collisionDetailsBox').innerHTML = `
        <div><strong>Tailor:</strong> ${escapeHtml(collisionResult.tailorName)} (#${collisionResult.tailorId})</div>
        <div><strong>Requested Window:</strong> ${dateStr} 14:30 - 15:15</div>
        <div><strong>Conflicting Appointment:</strong> #${collisionResult.conflictingAppointmentId}</div>
      `;
      openModal('collisionAlertModal');
      loadFittings();
    }
  } catch (err) {
    console.error('Demo error:', err);
  }
}

// =============================================================================
// EXECUTIVE REPORTS
// =============================================================================

function switchReportSubTab(subTab) {
  document.querySelectorAll('.report-subnav .subnav-btn').forEach((btn, idx) => {
    btn.classList.toggle('active',
      (subTab === 'pending' && idx === 0) ||
      (subTab === 'upcoming' && idx === 1) ||
      (subTab === 'revenue' && idx === 2)
    );
  });
  document.getElementById('subtab-pending').classList.toggle('active', subTab === 'pending');
  document.getElementById('subtab-upcoming').classList.toggle('active', subTab === 'upcoming');
  document.getElementById('subtab-revenue').classList.toggle('active', subTab === 'revenue');
}

async function loadAllReports() {
  loadPendingOrdersReport();
  loadUpcomingFittingsReport();
  loadMonthlyRevenueReport();
}

async function loadPendingOrdersReport() {
  const tbody = document.getElementById('reportPendingTableBody');
  const pending = orders.filter(o => o.currentStage !== 'DELIVERED' && o.currentStage !== 'CANCELLED');
  pending.sort((a, b) => new Date(a.expectedDeliveryDate) - new Date(b.expectedDeliveryDate)); // Comparator

  const totalVal = pending.reduce((s, o) => s + o.totalAmount, 0);
  const totalBal = pending.reduce((s, o) => s + o.balanceDue, 0);

  const today = new Date(); today.setHours(0,0,0,0);
  const overdueCount = pending.filter(o => new Date(o.expectedDeliveryDate) < today).length;

  document.getElementById('reportPendingTotalValue').textContent = formatCurrency(totalVal);
  document.getElementById('reportPendingTotalBalance').textContent = formatCurrency(totalBal);
  document.getElementById('reportPendingOverdueCount').textContent = overdueCount;

  if (pending.length === 0) {
    tbody.innerHTML = '<tr><td colspan="8" class="text-center text-muted">No pending orders.</td></tr>';
    return;
  }

  tbody.innerHTML = pending.map(o => {
    const due = new Date(o.expectedDeliveryDate); due.setHours(0,0,0,0);
    const diffDays = Math.round((due - today) / (1000 * 60 * 60 * 24));

    let urgencyPill = '';
    if (diffDays < 0) urgencyPill = `<span class="urgency-badge urgency-overdue">OVERDUE (${Math.abs(diffDays)}d)</span>`;
    else if (diffDays <= 3) urgencyPill = `<span class="urgency-badge urgency-urgent">URGENT (${diffDays}d left)</span>`;
    else urgencyPill = `<span class="urgency-badge urgency-normal">${diffDays} days left</span>`;

    return `
      <tr>
        <td><strong class="gold-text">#${o.orderId}</strong></td>
        <td><strong>${escapeHtml(o.customerName)}</strong></td>
        <td>${formatGarmentSummary(o.items)}</td>
        <td>${getStagePill(o.currentStage, o.stageDisplayName)}</td>
        <td>${formatDate(o.expectedDeliveryDate)}</td>
        <td>${urgencyPill}</td>
        <td>${formatCurrency(o.totalAmount)}</td>
        <td class="gold-text"><strong>${formatCurrency(o.balanceDue)}</strong></td>
      </tr>
    `;
  }).join('');
}

async function loadUpcomingFittingsReport() {
  const tbody = document.getElementById('reportUpcomingTableBody');
  const badge = document.getElementById('reportFittingsCountBadge');
  const upcoming = fittings.filter(f => f.status === 'SCHEDULED');
  upcoming.sort((a, b) => new Date(a.startTime) - new Date(b.startTime)); // Comparator

  badge.textContent = `${upcoming.length} Upcoming`;

  if (upcoming.length === 0) {
    tbody.innerHTML = '<tr><td colspan="8" class="text-center text-muted">No upcoming fittings scheduled.</td></tr>';
    return;
  }

  tbody.innerHTML = upcoming.map(f => `
    <tr>
      <td><strong>#${f.appointmentId}</strong></td>
      <td>${formatDate(f.date)}</td>
      <td><span class="meta-pill" style="color:var(--gold-primary)">${escapeHtml(f.timeSlot)}</span></td>
      <td><strong>${escapeHtml(f.tailorName)}</strong></td>
      <td>${escapeHtml(f.customerName)}</td>
      <td><strong class="gold-text">Order #${f.orderId}</strong></td>
      <td>${escapeHtml(f.fittingStage)}</td>
      <td>${escapeHtml(f.notes || '-')}</td>
    </tr>
  `).join('');
}

async function loadMonthlyRevenueReport() {
  const tbody = document.getElementById('reportRevenueTableBody');
  const barsContainer = document.getElementById('reportCategoryBars');

  // Group by YearMonth (Stream API equivalent)
  const monthMap = {};
  orders.filter(o => o.currentStage !== 'CANCELLED').forEach(o => {
    const ym = o.orderDate.substring(0, 7);
    if (!monthMap[ym]) {
      monthMap[ym] = { yearMonth: ym, totalOrders: 0, deliveredOrders: 0, grossRevenue: 0, advanceCollected: 0, pendingReceivable: 0, alterationsRev: 0, categoryMap: {} };
    }
    const m = monthMap[ym];
    m.totalOrders++;
    if (o.currentStage === 'DELIVERED') m.deliveredOrders++;
    m.grossRevenue += o.totalAmount;
    m.advanceCollected += o.advancePaid;
    m.pendingReceivable += o.balanceDue;

    (o.items || []).forEach(it => {
      const catName = it.garmentName || it.garmentCategory;
      m.categoryMap[catName] = (m.categoryMap[catName] || 0) + it.itemTotal;
      (it.alterations || []).forEach(alt => {
        m.alterationsRev += alt.cost;
      });
    });
  });

  const summaries = Object.values(monthMap).sort((a,b) => b.yearMonth.localeCompare(a.yearMonth));

  if (summaries.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted">No revenue records found.</td></tr>';
    barsContainer.innerHTML = '<div class="text-muted text-center py-4">No category data.</div>';
    return;
  }

  tbody.innerHTML = summaries.map(s => `
    <tr>
      <td><strong class="gold-text">${escapeHtml(s.yearMonth)}</strong></td>
      <td>${s.totalOrders} order(s)</td>
      <td><span style="color:#10B981">${s.deliveredOrders} delivered</span></td>
      <td><strong>${formatCurrency(s.grossRevenue)}</strong></td>
      <td style="color:#34D399;">${formatCurrency(s.advanceCollected)}</td>
      <td style="color:#F87171;">${formatCurrency(s.pendingReceivable)}</td>
      <td>${formatCurrency(s.alterationsRev)}</td>
    </tr>
  `).join('');

  // Category Breakdown Bars
  const latest = summaries[0];
  const catMap = latest.categoryMap || {};
  const catKeys = Object.keys(catMap);
  const totalRev = latest.grossRevenue > 0 ? latest.grossRevenue : 1;

  barsContainer.innerHTML = catKeys.map(k => {
    const amt = catMap[k] || 0;
    const pct = Math.round((amt / totalRev) * 100);
    return `
      <div class="cat-bar-item">
        <div class="cat-bar-label">
          <span><strong>${escapeHtml(k)}</strong></span>
          <span>${formatCurrency(amt)} (${pct}%)</span>
        </div>
        <div class="cat-bar-track">
          <div class="cat-bar-fill" style="width: ${pct}%;"></div>
        </div>
      </div>
    `;
  }).join('');
}

// =============================================================================
// MODAL CONTROLLERS & FORM SUBMISSIONS
// =============================================================================

function openModal(id) {
  const m = document.getElementById(id);
  if (m) m.classList.add('show');
}

function closeModal(id) {
  const m = document.getElementById(id);
  if (m) m.classList.remove('show');
}

function openCustomerModal() {
  document.getElementById('customerForm').reset();
  const pills = document.getElementById('custCategoryPills');
  pills.innerHTML = garments.map(g => `
    <label class="checkbox-container">
      <input type="checkbox" name="preferredCat" value="${g.category}">
      <span class="checkmark"></span>
      <span>${g.displayName}</span>
    </label>
  `).join('');
  openModal('customerModal');
}

async function submitCustomerForm(e) {
  e.preventDefault();
  const name = document.getElementById('custFullName').value;
  const phone = document.getElementById('custPhone').value;
  const email = document.getElementById('custEmail').value;
  const address = document.getElementById('custAddress').value;

  const cats = [];
  document.querySelectorAll('input[name="preferredCat"]:checked').forEach(c => cats.push(c.value));

  if (isLocalFallback) {
    const newCust = {
      customerId: customers.length + 1,
      fullName: name,
      phoneNumber: phone,
      email: email,
      address: address,
      registrationDate: new Date().toISOString().split('T')[0],
      profiles: []
    };
    customers.push(newCust);
    showToast(`Client ${name} registered successfully!`, 'success');
    closeModal('customerModal');
    loadCustomers();
    loadDashboard();
    return;
  }

  try {
    const res = await fetch(`${API_BASE}/customers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName: name, phoneNumber: phone, email, address, categories: cats })
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.message || 'Failed to register customer');

    showToast(`Client ${name} registered successfully!`, 'success');
    closeModal('customerModal');
    loadCustomers();
    loadDashboard();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function openMeasurementsModal(customerId) {
  const client = customers.find(c => c.customerId === customerId);
  if (!client) return;

  document.getElementById('measureCustId').value = customerId;
  document.getElementById('measureCustName').textContent = client.fullName;
  document.getElementById('measurementsForm').reset();

  const select = document.getElementById('measureGarmentSelect');
  select.innerHTML = garments.map(g => `<option value="${g.category}">${g.displayName}</option>`).join('');

  renderMeasurementFields();
  openModal('measurementsModal');
}

function renderMeasurementFields() {
  const select = document.getElementById('measureGarmentSelect');
  const catKey = select.value;
  const garment = garments.find(g => g.category === catKey);
  const container = document.getElementById('measurementsFieldsGrid');
  const unit = document.getElementById('measureUnit').value;

  if (!garment) return;

  container.innerHTML = garment.standardFields.map(f => `
    <div class="form-group">
      <label>${escapeHtml(f)} (${unit.toLowerCase()}) *</label>
      <input type="number" step="0.25" min="1" required data-field="${escapeHtml(f)}" placeholder="0.0">
    </div>
  `).join('');
}

function updateUnitLabels() {
  renderMeasurementFields();
}

async function submitMeasurementsForm(e) {
  e.preventDefault();
  const customerId = parseInt(document.getElementById('measureCustId').value);
  const garmentCategory = document.getElementById('measureGarmentSelect').value;
  const unit = document.getElementById('measureUnit').value;
  const fitPreference = document.getElementById('measureFit').value;
  const notes = document.getElementById('measureNotes').value;

  const measurements = {};
  document.querySelectorAll('#measurementsFieldsGrid input').forEach(inp => {
    const field = inp.getAttribute('data-field');
    const val = parseFloat(inp.value);
    if (field && !isNaN(val)) measurements[field] = val;
  });

  const garmentObj = garments.find(g => g.category === garmentCategory);

  if (isLocalFallback) {
    const client = customers.find(c => c.customerId === customerId);
    if (client) {
      if (!client.profiles) client.profiles = [];
      client.profiles.push({
        profileId: Date.now(),
        garmentCategory,
        garmentName: garmentObj ? garmentObj.displayName : garmentCategory,
        unit,
        fitPreference,
        notes,
        measurements,
        recordedDate: new Date().toISOString().split('T')[0]
      });
    }
    showToast('Measurement profile saved!', 'success');
    closeModal('measurementsModal');
    loadCustomers();
    showClientMeasurements(customerId);
    return;
  }

  try {
    const res = await fetch(`${API_BASE}/customers/${customerId}/measurements`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ garmentCategory, unit, fitPreference, notes, measurements })
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.message || 'Failed to save measurements');

    showToast('Measurement profile saved!', 'success');
    closeModal('measurementsModal');
    await loadCustomers();
    showClientMeasurements(customerId);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// =============================================================================
// ORDER STUDIO & LIVE PRICING CALCULATOR
// =============================================================================

function openOrderModal() {
  document.getElementById('orderForm').reset();
  initDefaultDatePickers();

  const custSelect = document.getElementById('orderCustSelect');
  custSelect.innerHTML = customers.map(c => `<option value="${c.customerId}">${escapeHtml(c.fullName)} (${escapeHtml(c.phoneNumber)})</option>`).join('');

  document.getElementById('orderItemsContainer').innerHTML = '';
  addOrderItemRow();
  recalculateOrderStudio();
  openModal('orderModal');
}

function addOrderItemRow() {
  const container = document.getElementById('orderItemsContainer');
  const rowId = 'item_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4);

  const div = document.createElement('div');
  div.className = 'item-row-card';
  div.id = rowId;
  div.innerHTML = `
    <div class="item-row-grid">
      <div class="form-group">
        <label>Garment Type</label>
        <select class="item-garment-select" onchange="recalculateOrderStudio()">
          ${garments.map(g => `<option value="${g.category}" data-price="${g.basePrice}">${g.displayName} ($${g.basePrice})</option>`).join('')}
        </select>
      </div>
      <div class="form-group">
        <label>Quantity</label>
        <input type="number" class="item-qty-input" value="1" min="1" max="10" oninput="recalculateOrderStudio()">
      </div>
      <div class="form-group">
        <label>Fabric Tier</label>
        <select class="item-fabric-select" onchange="recalculateOrderStudio()">
          <option value="CUSTOMER_PROVIDED" data-cost="0">Customer Fabric (+$0)</option>
          <option value="STORE_STANDARD" data-cost="20">Store Standard (+$20)</option>
          <option value="STORE_PREMIUM" data-cost="60" selected>Store Premium Wool (+$60)</option>
          <option value="STORE_LUXURY" data-cost="120">Store Luxury Silk/Cashmere (+$120)</option>
        </select>
      </div>
      <div class="form-group">
        <label>Fabric Notes</label>
        <input type="text" class="item-fabric-desc" placeholder="e.g. Navy Super 130s Wool">
      </div>
      <div>
        <label>&nbsp;</label>
        <button type="button" class="btn btn-outline-danger btn-sm" onclick="removeOrderItemRow('${rowId}')">&times;</button>
      </div>
    </div>

    <!-- Alterations Sublist -->
    <div class="alterations-sublist">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 6px;">
        <span style="font-size:11px; font-weight:600; color:var(--text-muted);">Required Alterations:</span>
        <button type="button" class="btn-text" style="font-size:11px;" onclick="addAlterationRow('${rowId}')">+ Add Alteration</button>
      </div>
      <div class="alterations-container"></div>
    </div>
  `;
  container.appendChild(div);
  recalculateOrderStudio();
}

function removeOrderItemRow(rowId) {
  const el = document.getElementById(rowId);
  if (el) el.remove();
  recalculateOrderStudio();
}

function addAlterationRow(itemRowId) {
  const itemCard = document.getElementById(itemRowId);
  if (!itemCard) return;
  const container = itemCard.querySelector('.alterations-container');
  const altId = 'alt_' + Date.now();

  const div = document.createElement('div');
  div.id = altId;
  div.style.cssText = 'display:flex; gap:10px; align-items:center; margin-bottom:4px;';
  div.innerHTML = `
    <input type="text" class="alt-desc" placeholder="e.g. Taper waist 1.5 in / Monogram cuff" style="flex:2; padding:6px 10px; font-size:12px;">
    <input type="number" class="alt-cost" value="25" min="0" step="5" style="width:90px; padding:6px 10px; font-size:12px;" oninput="recalculateOrderStudio()">
    <button type="button" class="btn-text" style="color:#F87171;" onclick="document.getElementById('${altId}').remove(); recalculateOrderStudio();">&times;</button>
  `;
  container.appendChild(div);
  recalculateOrderStudio();
}

function recalculateOrderStudio() {
  let subtotal = 0;
  let totalAlterations = 0;

  const itemCards = document.querySelectorAll('.item-row-card');
  itemCards.forEach(card => {
    const garmentSelect = card.querySelector('.item-garment-select');
    const basePrice = parseFloat(garmentSelect.selectedOptions[0]?.getAttribute('data-price') || 0);
    const qty = parseInt(card.querySelector('.item-qty-input').value) || 1;
    const fabricSelect = card.querySelector('.item-fabric-select');
    const fabricCost = parseFloat(fabricSelect.selectedOptions[0]?.getAttribute('data-cost') || 0);

    let itemAlts = 0;
    card.querySelectorAll('.alt-cost').forEach(altInput => {
      itemAlts += parseFloat(altInput.value) || 0;
    });

    totalAlterations += itemAlts * qty;
    subtotal += (basePrice + fabricCost) * qty;
  });

  const isRush = document.getElementById('orderRushCheck')?.checked;
  const rushRow = document.getElementById('priceRushRow');
  const rushSurcharge = isRush ? Math.round((subtotal + totalAlterations) * 0.20 * 100) / 100 : 0;
  if (rushRow) {
    rushRow.style.display = isRush ? 'flex' : 'none';
    document.getElementById('priceRush').textContent = formatCurrency(rushSurcharge);
  }

  const advance = parseFloat(document.getElementById('orderAdvance')?.value || 0);
  const discount = parseFloat(document.getElementById('orderDiscount')?.value || 0);

  const taxable = Math.max(0, subtotal + totalAlterations + rushSurcharge - discount);
  const tax = Math.round(taxable * 0.08 * 100) / 100;
  const total = taxable + tax;
  const balance = Math.max(0, total - advance);

  document.getElementById('priceSubtotal').textContent = formatCurrency(subtotal);
  document.getElementById('priceAlterations').textContent = formatCurrency(totalAlterations);
  document.getElementById('priceTax').textContent = formatCurrency(tax);
  document.getElementById('priceTotal').textContent = formatCurrency(total);
  document.getElementById('priceBalance').textContent = formatCurrency(balance);
}

async function submitOrderForm(e) {
  e.preventDefault();
  const customerId = parseInt(document.getElementById('orderCustSelect').value);
  const expectedDeliveryDate = document.getElementById('orderDeliveryDate').value;
  const rushOrder = document.getElementById('orderRushCheck').checked;
  const advancePaid = parseFloat(document.getElementById('orderAdvance').value || 0);
  const discountAmount = parseFloat(document.getElementById('orderDiscount').value || 0);
  const notes = document.getElementById('orderNotes').value;

  const items = [];
  document.querySelectorAll('.item-row-card').forEach(card => {
    const garmentCategory = card.querySelector('.item-garment-select').value;
    const gObj = garments.find(g => g.category === garmentCategory);
    const qty = parseInt(card.querySelector('.item-qty-input').value) || 1;
    const fabricSelect = card.querySelector('.item-fabric-select');
    const fabricSource = fabricSelect.value;
    const fabricCostPerUnit = parseFloat(fabricSelect.selectedOptions[0]?.getAttribute('data-cost') || 0);
    const fabricDescription = card.querySelector('.item-fabric-desc').value;

    const alterations = [];
    card.querySelectorAll('.alterations-container div').forEach(altDiv => {
      const desc = altDiv.querySelector('.alt-desc')?.value;
      const cost = parseFloat(altDiv.querySelector('.alt-cost')?.value || 0);
      if (desc) alterations.push({ description: desc, cost });
    });

    const unitAlts = alterations.reduce((s, a) => s + a.cost, 0);
    const basePrice = gObj ? gObj.basePrice : 100;
    const unitPrice = basePrice + fabricCostPerUnit + unitAlts;

    items.push({
      garmentCategory,
      garmentName: gObj ? gObj.displayName : garmentCategory,
      quantity: qty,
      fabricSource,
      fabricDescription,
      fabricCostPerUnit,
      unitBasePrice: basePrice,
      unitAlterationsCost: unitAlts,
      unitPrice,
      itemTotal: unitPrice * qty,
      alterations
    });
  });

  if (items.length === 0) {
    showToast('Add at least one garment to the order.', 'error');
    return;
  }

  const subtotal = items.reduce((s, i) => s + i.itemTotal, 0);
  const rushFee = rushOrder ? Math.round(subtotal * 0.20 * 100) / 100 : 0;
  const taxable = Math.max(0, subtotal + rushFee - discountAmount);
  const taxAmount = Math.round(taxable * 0.08 * 100) / 100;
  const totalAmount = taxable + taxAmount;
  const balanceDue = Math.max(0, totalAmount - advancePaid);

  if (isLocalFallback) {
    const client = customers.find(c => c.customerId === customerId);
    const newOrder = {
      orderId: orders.length + 1,
      customerId,
      customerName: client ? client.fullName : 'Guest',
      customerPhone: client ? client.phoneNumber : '',
      orderDate: new Date().toISOString().split('T')[0],
      expectedDeliveryDate,
      currentStage: 'MEASUREMENTS_TAKEN',
      stageDisplayName: 'Measurements Taken',
      allowedNextStages: ['CUTTING', 'CANCELLED'],
      rushOrder,
      rushSurcharge: rushFee,
      subtotal,
      taxRate: 0.08,
      taxAmount,
      discountAmount,
      totalAmount,
      advancePaid,
      balanceDue,
      notes,
      items,
      stageHistories: [
        { historyId: Date.now(), fromStageName: 'Initial Placement', toStageName: 'Measurements Taken', formattedTime: 'Just now', changedBy: 'Order Placement Desk', notes: 'Order placed' }
      ]
    };
    orders.push(newOrder);
    showToast(`Order #${newOrder.orderId} created successfully! Total: $${totalAmount}`, 'success');
    closeModal('orderModal');
    loadOrders();
    loadDashboard();
    return;
  }

  try {
    const res = await fetch(`${API_BASE}/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerId, expectedDeliveryDate, rushOrder,
        advancePaid, discountAmount, notes, items
      })
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.message || 'Failed to place order');

    showToast(`Order #${result.orderId} created successfully! Total: $${result.totalAmount}`, 'success');
    closeModal('orderModal');
    loadOrders();
    loadDashboard();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// =============================================================================
// STAGE TRANSITION WORKFLOW CONTROLLER
// =============================================================================

function openTransitionModal(orderId) {
  const order = orders.find(o => o.orderId === orderId);
  if (!order) return;

  document.getElementById('transOrderId').value = orderId;
  document.getElementById('transOrderLabel').textContent = `#${orderId} (${order.customerName})`;
  document.getElementById('transCurrentBadge').textContent = order.stageDisplayName || order.currentStage;

  const select = document.getElementById('transNextStageSelect');
  const allowed = order.allowedNextStages || [];

  if (allowed.length === 0) {
    select.innerHTML = '<option value="">No allowed transitions (Terminal Stage)</option>';
  } else {
    select.innerHTML = allowed.map(st => `
      <option value="${st}">${formatStageName(st)}</option>
    `).join('');
  }

  openModal('transitionModal');
}

async function submitTransitionForm(e) {
  e.preventDefault();
  const orderId = parseInt(document.getElementById('transOrderId').value);
  const nextStage = document.getElementById('transNextStageSelect').value;
  const staffName = document.getElementById('transStaff').value;
  const remarks = document.getElementById('transRemarks').value;

  if (!nextStage) {
    showToast('No valid stage transition selected.', 'error');
    return;
  }

  if (isLocalFallback) {
    const order = orders.find(o => o.orderId === orderId);
    if (order) {
      const prev = order.currentStage;
      order.currentStage = nextStage;
      order.stageDisplayName = formatStageName(nextStage);

      // Recalculate next allowed stages
      if (nextStage === 'CUTTING') order.allowedNextStages = ['STITCHING', 'CANCELLED'];
      else if (nextStage === 'STITCHING') order.allowedNextStages = ['FITTING', 'READY_FOR_DELIVERY', 'CANCELLED'];
      else if (nextStage === 'FITTING') order.allowedNextStages = ['STITCHING', 'READY_FOR_DELIVERY', 'CANCELLED'];
      else if (nextStage === 'READY_FOR_DELIVERY') order.allowedNextStages = ['DELIVERED', 'FITTING', 'STITCHING'];
      else if (nextStage === 'DELIVERED') order.allowedNextStages = [];

      order.stageHistories.push({
        historyId: Date.now(),
        fromStageName: formatStageName(prev),
        toStageName: formatStageName(nextStage),
        formattedTime: 'Just now',
        changedBy: staffName,
        notes: remarks
      });
    }

    showToast(`Order #${orderId} transitioned to ${formatStageName(nextStage)}`, 'success');
    closeModal('transitionModal');
    loadOrders();
    loadDashboard();
    return;
  }

  try {
    const res = await fetch(`${API_BASE}/orders/${orderId}/transition`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nextStage, staffName, remarks })
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.message || 'Stage transition rejected');

    showToast(result.message || 'Order stage advanced', 'success');
    closeModal('transitionModal');
    loadOrders();
    loadDashboard();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// =============================================================================
// ORDER DOSSIER & AUDIT TIMELINE
// =============================================================================

function viewOrderDossier(orderId) {
  const order = orders.find(o => o.orderId === orderId);
  if (!order) return;

  document.getElementById('detailOrderRef').textContent = `#${order.orderId}`;
  const container = document.getElementById('orderDetailsContent');

  container.innerHTML = `
    <div class="current-stage-banner" style="margin-bottom: 16px;">
      <div>Client: <strong>${escapeHtml(order.customerName)}</strong> (${escapeHtml(order.customerPhone || '')})</div>
      <div>Current Stage: ${getStagePill(order.currentStage, order.stageDisplayName)}</div>
    </div>

    <h4 style="font-size:13px; color:var(--gold-primary); text-transform:uppercase; margin-bottom:8px;">Garment Line Items</h4>
    <div style="margin-bottom:16px;">
      ${(order.items || []).map(it => `
        <div class="item-row-card" style="margin-bottom:6px;">
          <div style="display:flex; justify-content:space-between;">
            <strong>${it.quantity}x ${escapeHtml(it.garmentName || it.garmentCategory)}</strong>
            <span class="gold-text">${formatCurrency(it.itemTotal)}</span>
          </div>
          <div style="font-size:11px; color:var(--text-muted);">${escapeHtml(it.fabricDescription || it.fabricSource)}</div>
          ${(it.alterations || []).length > 0 ? `
            <div style="font-size:11px; color:var(--text-dim); margin-top:4px;">
              Alterations: ${(it.alterations || []).map(a => `${escapeHtml(a.description)} (+$${a.cost})`).join(', ')}
            </div>
          ` : ''}
        </div>
      `).join('')}
    </div>

    <h4 style="font-size:13px; color:var(--gold-primary); text-transform:uppercase; margin-bottom:8px;">Financial Ledger</h4>
    <div class="pricing-summary-panel" style="margin-top:0; margin-bottom:16px;">
      <div class="pricing-row"><span>Subtotal:</span><span>${formatCurrency(order.subtotal)}</span></div>
      ${order.rushOrder ? `<div class="pricing-row"><span>Rush Surcharge:</span><span>${formatCurrency(order.rushSurcharge)}</span></div>` : ''}
      <div class="pricing-row"><span>Tax (8%):</span><span>${formatCurrency(order.taxAmount)}</span></div>
      <div class="pricing-row total-row"><span>Total:</span><span class="gold-text">${formatCurrency(order.totalAmount)}</span></div>
      <div class="pricing-row"><span>Advance Paid:</span><span style="color:#10B981">${formatCurrency(order.advancePaid)}</span></div>
      <div class="pricing-row"><span>Balance Due:</span><span style="color:#F87171; font-weight:700;">${formatCurrency(order.balanceDue)}</span></div>
    </div>

    <h4 style="font-size:13px; color:var(--gold-primary); text-transform:uppercase; margin-bottom:8px;">Production Audit History Timeline</h4>
    <div style="display:flex; flex-direction:column; gap:8px;">
      ${(order.stageHistories || []).map(sh => `
        <div style="background:rgba(13,19,34,0.6); padding:10px 14px; border-radius:4px; border:1px solid var(--border-card);">
          <div style="display:flex; justify-content:space-between; font-size:11px; color:var(--text-dim);">
            <span>${escapeHtml(sh.formattedTime || sh.timestamp)}</span>
            <span>By: <strong>${escapeHtml(sh.changedBy)}</strong></span>
          </div>
          <div style="font-size:13px; color:var(--gold-primary); margin-top:2px;">
            ${escapeHtml(sh.fromStageName || 'Start')} &rarr; <strong>${escapeHtml(sh.toStageName)}</strong>
          </div>
          ${sh.notes ? `<div style="font-size:12px; color:var(--text-muted); margin-top:2px;">${escapeHtml(sh.notes)}</div>` : ''}
        </div>
      `).join('')}
    </div>
  `;

  openModal('orderDetailsModal');
}

// =============================================================================
// PAYMENT RECORDING
// =============================================================================

function openPaymentModal(orderId, balance) {
  document.getElementById('payOrderId').value = orderId;
  document.getElementById('payOrderLabel').textContent = `#${orderId}`;
  document.getElementById('payBalanceLabel').textContent = formatCurrency(balance);
  document.getElementById('payAmount').value = balance;
  openModal('paymentModal');
}

async function submitPaymentForm(e) {
  e.preventDefault();
  const orderId = parseInt(document.getElementById('payOrderId').value);
  const amount = parseFloat(document.getElementById('payAmount').value);

  if (isLocalFallback) {
    const order = orders.find(o => o.orderId === orderId);
    if (order) {
      order.advancePaid += amount;
      order.balanceDue = Math.max(0, order.totalAmount - order.advancePaid);
    }
    showToast(`Payment of $${amount} recorded successfully`, 'success');
    closeModal('paymentModal');
    loadOrders();
    loadDashboard();
    return;
  }

  try {
    const res = await fetch(`${API_BASE}/orders/${orderId}/payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount })
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.message || 'Payment failed');

    showToast(result.message || 'Payment recorded', 'success');
    closeModal('paymentModal');
    loadOrders();
    loadDashboard();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// =============================================================================
// FITTING SCHEDULING FORM
// =============================================================================

function openFittingModal() {
  document.getElementById('fittingForm').reset();
  initDefaultDatePickers();

  const orderSelect = document.getElementById('fitOrderSelect');
  orderSelect.innerHTML = orders.filter(o => o.currentStage !== 'DELIVERED').map(o => `
    <option value="${o.orderId}" data-custid="${o.customerId}">Order #${o.orderId} - ${escapeHtml(o.customerName)} (${escapeHtml(o.stageDisplayName)})</option>
  `).join('');

  checkTailorAvailability();
  openModal('fittingModal');
}

function handleFittingOrderSelected() {
  checkTailorAvailability();
}

async function submitFittingForm(e) {
  e.preventDefault();
  const orderId = parseInt(document.getElementById('fitOrderSelect').value);
  const order = orders.find(o => o.orderId === orderId);
  const customerId = order ? order.customerId : 1;
  const tailorId = parseInt(document.getElementById('fitTailorSelect').value);
  const tailor = tailors.find(t => t.tailorId === tailorId);
  const date = document.getElementById('fitDate').value;
  const startTime = document.getElementById('fitTime').value;
  const durationMinutes = parseInt(document.getElementById('fitDuration').value || 45);
  const fittingStage = document.getElementById('fitStageSelect').value;
  const notes = document.getElementById('fitNotes').value;

  const startIso = `${date}T${startTime}`;
  const endD = new Date(new Date(startIso).getTime() + durationMinutes * 60000);
  const endHours = String(endD.getHours()).padStart(2, '0');
  const endMins = String(endD.getMinutes()).padStart(2, '0');
  const endIso = `${date}T${endHours}:${endMins}`;

  if (isLocalFallback) {
    // Check overlap: start < B_end && B_start < end
    const conflict = fittings.find(f => f.tailorId === tailorId && f.status === 'SCHEDULED' && (f.startTime < endIso && startIso < f.endTime));

    if (conflict) {
      document.getElementById('collisionAlertMessage').textContent =
        `Fitting collision detected for Tailor '${tailor.name}' (ID #${tailorId}): Requested [${date} ${startTime} - ${endHours}:${endMins}] conflicts with existing Appointment #${conflict.appointmentId}.`;
      document.getElementById('collisionDetailsBox').innerHTML = `
        <div><strong>Assigned Tailor:</strong> ${escapeHtml(tailor.name)} (#${tailorId})</div>
        <div><strong>Conflicting Appointment:</strong> #${conflict.appointmentId} (${conflict.timeSlot})</div>
      `;
      openModal('collisionAlertModal');
      return;
    }

    const newApt = {
      appointmentId: fittings.length + 1,
      orderId,
      customerId,
      customerName: order ? order.customerName : 'Client',
      tailorId,
      tailorName: tailor ? tailor.name : 'Master Tailor',
      date,
      timeSlot: `${startTime} - ${endHours}:${endMins}`,
      startTime: startIso,
      endTime: endIso,
      fittingStage,
      status: 'SCHEDULED',
      notes
    };
    fittings.push(newApt);
    showToast('Appointment confirmed!', 'success');
    closeModal('fittingModal');
    loadFittings();
    loadDashboard();
    return;
  }

  try {
    const res = await fetch(`${API_BASE}/fittings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderId, customerId, tailorId, date, startTime, durationMinutes, fittingStage, notes
      })
    });
    const result = await res.json();

    if (res.status === 409) {
      document.getElementById('collisionAlertMessage').textContent = result.message || 'Collision detected';
      document.getElementById('collisionDetailsBox').innerHTML = `
        <div><strong>Tailor:</strong> ${escapeHtml(result.tailorName)} (#${result.tailorId})</div>
        <div><strong>Conflicting Appointment ID:</strong> #${result.conflictingAppointmentId}</div>
      `;
      openModal('collisionAlertModal');
      return;
    }

    if (!res.ok) throw new Error(result.message || 'Failed to schedule fitting');

    showToast(result.message || 'Appointment confirmed!', 'success');
    closeModal('fittingModal');
    loadFittings();
    loadDashboard();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// =============================================================================
// SEED DEMO DATA ACTION
// =============================================================================

async function seedDemoData() {
  if (isLocalFallback) {
    seedLocalDefaultData();
    showToast('Atelier demonstration data refreshed!', 'success');
    await loadAllData();
    return;
  }

  try {
    showToast('Seeding atelier demonstration records...', 'info');
    const res = await fetch(`${API_BASE}/seed`, { method: 'POST' });
    const result = await res.json();
    showToast(result.message || 'Atelier data seeded!', 'success');
    await loadAllData();
  } catch (e) {
    seedLocalDefaultData();
    showToast('Atelier demonstration data refreshed (local)!', 'success');
    await loadAllData();
  }
}

// =============================================================================
// UI HELPERS & FORMATTERS
// =============================================================================

function populateGarmentSelects() {
  const gSelect = document.getElementById('measureGarmentSelect');
  if (gSelect) {
    gSelect.innerHTML = garments.map(g => `<option value="${g.category}">${g.displayName}</option>`).join('');
  }
}

function populateTailorSelects() {
  const tSelect = document.getElementById('fitTailorSelect');
  if (tSelect) {
    tSelect.innerHTML = tailors.map(t => `<option value="${t.tailorId}">${escapeHtml(t.name)} (${escapeHtml(t.specialtyName || t.specialty)})</option>`).join('');
  }
}

function populateCustomerSelects() {
  const cSelect = document.getElementById('orderCustSelect');
  if (cSelect) {
    cSelect.innerHTML = customers.map(c => `<option value="${c.customerId}">${escapeHtml(c.fullName)} (${escapeHtml(c.phoneNumber)})</option>`).join('');
  }
}

function formatCurrency(val) {
  return '$' + (Number(val) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatDate(dateStr) {
  if (!dateStr) return '-';
  const d = new Date(dateStr);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatGarmentSummary(items) {
  if (!items || items.length === 0) return '-';
  return items.map(it => `${it.quantity}x ${it.garmentName || it.garmentCategory}`).join(', ');
}

function countAlterations(items) {
  if (!items) return 0;
  return items.reduce((sum, it) => sum + (it.alterations ? it.alterations.length : 0), 0);
}

function getStagePill(stage, label) {
  const cls = (stage || '').toLowerCase().replace(/_/g, '-');
  return `<span class="status-pill status-${cls}">${escapeHtml(label || stage || 'Unknown')}</span>`;
}

function getUrgencyBadge(dateStr, stage) {
  if (stage === 'DELIVERED' || stage === 'CANCELLED') return '';
  const today = new Date();
  today.setHours(0,0,0,0);
  const due = new Date(dateStr);
  due.setHours(0,0,0,0);
  const diffDays = Math.round((due - today) / (1000 * 60 * 60 * 24));

  if (diffDays < 0) return `<span class="urgency-badge urgency-overdue">OVERDUE (${Math.abs(diffDays)}d)</span>`;
  if (diffDays <= 3) return `<span class="urgency-badge urgency-urgent">URGENT (${diffDays}d)</span>`;
  return `<span class="urgency-badge urgency-normal">${diffDays}d left</span>`;
}

function formatStageName(st) {
  return st.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
}

function escapeHtml(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `<span>${type === 'success' ? '&#10004;' : (type === 'error' ? '&#9888;' : '&#9432;')}</span> <span>${escapeHtml(message)}</span>`;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(10px)';
    setTimeout(() => toast.remove(), 250);
  }, 4000);
}
