# InvestMate Admin Panel: API Integration Guide

This guide provides everything a frontend developer needs to design and implement the InvestMate Admin Panel. It covers core logic, administrative routes, request/response structures, and financial flow mechanics.

---

## 🔐 1. Authentication & Security

### Base URL
`{{BACKEND_URL}}/api/admin`

### Authorization
All admin routes require a valid JWT in the headers:
`Authorization: Bearer <your_access_token>`

> [!IMPORTANT]
> The backend rotates access tokens via `/api/auth/refresh-token`. Ensure your frontend interceptor handles 401/403 errors by attempting a refresh before logging the user out.

---

## 📊 2. Dashboard Analytics

### Platform Overview
**Endpoint**: `GET /dashboard`  
**Purpose**: Populate the main dashboard cards with high-level platform health metrics.

**Response Structure**:
```json
{
  "success": true,
  "dashboard": {
    "totalUsers": 1250,
    "totalProjects": 45,
    "totalActiveProjects": 12,
    "totalClosedProjects": 33,
    "totalInvestedCapital": 5000000.00,
    "totalReturnsDistributed": 1200000.50,
    "activeInvestorCount": 850,
    "distributionByType": [
      { "_id": "Revenue", "invested": 3000000 },
      { "_id": "Profit Share", "invested": 2000000 }
    ]
  }
}
```

---

## 📁 3. Cloudinary & Asset Management

### Storage Health
**Endpoint**: `GET /cloudinary-stats`  
**Purpose**: Show storage usage and "Orphan" count (files in cloud vs files in DB).

### Detailed Stats & Cleanup
**Endpoint**: `POST /detailed-stats`  
**Body**:
```json
{
  "max_results": 500,
  "check_orphans": true
}
```
**Response**: Returns full resource list and an array of `orphans` (public_ids of unused files).

---

## 💰 4. Financial Operations (The "Brain")

The InvestMate financial system is designed for **Atomicity**. If a distribution to 100 users fails at user #99, the entire batch is rolled back to prevent data corruption.

### A. Professional Return Distribution
**Endpoint**: `POST /return-distribute`  
**Purpose**: Payout investors for a specific project.

| Field | Type | Description |
| :--- | :--- | :--- |
| `projectId` | String | Target project ID. |
| `amount` | Number | **Proportional**: Total pool to split. **Flat**: Amount per user. |
| `mode` | String | `proportional` (share %) or `flat` (fixed). |
| `rewardTier` | String | `Revenue` or `Profit Share`. |
| `returnType` | String | `partial` (monthly/quarterly) or `full` (final exit). |

**Logic Flow (Gateway Integrated)**:
1. Frontend sends distribution request.
2. Backend calculates shares and stores them in a `pending` Payment's `metadata`.
3. Backend initiates an SSLCommerz session for the total pool amount.
4. Backend returns a `url` (SSLCommerz Gateway).
5. Frontend redirects the Admin to the gateway.
6. Upon successful admin payment, the backend Webhook triggers `distributionService.finalizeReturnDistribution`.
7. Users' wallet balances and project stats are updated atomically.

### Bulk Project Closure (Updated)
**Endpoint**: `POST /api/admin/bulk-project-closure`
**Status**: Authentication Required (Admin)

Refactored to follow the gateway redirection pattern if a final distribution is requested.

**Request Payload**:
```json
{
  "projectId": "67a3...",
  "distributeFinal": true,
  "finalAmount": 50000,
  "returnType": "Revenue",
  "rewardTier": "Revenue"
}
```

**Flow**:
1. If `distributeFinal` is true, the system calculates distributions and initiates an SSLCommerz session.
2. The user is redirected to the gateway.
3. Upon confirmation, the backend atomically closes the project and updates all investor statuses.

---

### Gateway Monitoring (Orphaned Sessions)
**Endpoint**: `GET /api/admin/orphaned-sessions`
**Status**: Authentication Required (Admin)

Lists pending payments that have been abandoned or abandoned for more than 30 minutes.

**Response**:
```json
{
  "success": true,
  "count": 5,
  "orphaned": [ ... ]
}
```

---

## 📈 5. Project-Level Analytics

### Project Dashboard
**Endpoint**: `GET /project-dashboard/:projectId`  
**Purpose**: Detailed drill-down for a single project management page.

**Response Includes**:
- **Project Info**: Title, goal, raised, status, risk grade.
- **Tiers Stats**: Grouped breakdown of how much was invested in Revenue vs Profit Share.
- **Investors List**: Array of specific payment records with user contact info and `remainingReturnableAmount`.

### Project Removal
**Endpoint**: `DELETE /api/project/delete/:id`
**Status**: Authentication Required (Admin)
**Purpose**: Permanently remove a project from the system. 

> [!CAUTION]
> This is a destructive operation. Ensure that no active financial records (investments) are tied to the project before deletion to avoid data inconsistency.

---

## 🛠 6. Payment Validation & Methods

To ensure financial consistency, the backend enforces strict validation on investment amounts and methods.

### A. Tier-Based Standard Amounts
Investments are only accepted in fixed denominations based on the selected tier.
- **Revenue Tier**: `5000`, `10000`, `20000`, `50000`, `100000`
- **Profit Share Tier**: `100000`, `200000`, `300000`, `400000`, `500000`

### B. Mobile Banking Sub-types
If `paymentMethod` is set to `MobileBanking`, the `mobileBankingType` field is **required**.
- **Supported Types**: `bkash`, `nagad`, `rocket`, `upay`

---

## 💡 7. Tips for Frontend Implementation

### A. Professional UX & State Management
1. **Transaction Awareness**: Financial operations (investments/distributions) may take 2-5 seconds. Always use a **global loading overlay** or disabled button states to prevent double-submissions.
2. **Redirection Lifecycle**: When redirecting to SSLCommerz, the user leaves your app. **Save the current state** (e.g., current tab, project ID) to `localStorage` or `sessionStorage` before redirection so you can restore the context when they return.
3. **Synchronous Fallback**: Since Redis is currently disabled, certain operations (like notifications) run synchronously. Expect slightly longer response times (approx +500ms) for `/return-distribute` as the server waits for email delivery.

### B. Data Visualization & Performance
4. **Financial Health Charts**: Use libraries like **Recharts** or **Chart.js** to visualize the `distributionByType` and `raised` vs `goal` metrics. Prefer "Donut" charts for distributions and "Area" charts for investment trends.
5. **Table Virtualization**: For projects with thousands of investors, the `investors` list in `GET /project-dashboard/:projectId` can get large. Use **Virtual Scrolling** (e.g., `react-window` or `vue-virtual-scroller`) to maintain 60fps performance.
6. **Currency Formatting**: Standardize currency display using the `Intl.NumberFormat` API:
   ```javascript
   new Intl.NumberFormat('en-BD', { style: 'currency', currency: 'BDT' }).format(amount);
   ```

### C. Error Handling
7. **Global Toast System**: The API returns standard `message` fields in every response. Implement a reactive toast system to show success/error feedback instantly.
8. **401/403 Interceptors**: Implement an Axios (or fetch) interceptor to automatically handle token refreshing via `/api/auth/refresh-token` before the user's session expires.
