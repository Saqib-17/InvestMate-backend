# InvestMate Backend Documentation

This document provides a comprehensive overview of the InvestMate backend system, including architecture, logical flow, data integrity, and API reference.

## 1. System Architecture

The InvestMate backend is built using the MEVN stack (MongoDB, Express, Vue.js, Node.js - with Vue.js on the frontend). It follows a standard MVC (Model-View-Controller) pattern for organizational clarity.

- **server.js**: Entry point of the application. Sets up middleware, routes, and database connection.
- **config/**: Configuration files for database (Mongoose) and external services (Cloudinary).
- **models/**: Mongoose schemas defining the data structure for Users, Projects, Payments, and Return Batches.
- **controllers/**: Logical handlers for each route, interacting with models and external APIs.
- **routes/**: Route definitions mapping URL paths to controller functions.
- **middleware/**: Custom middleware for authentication (JWT), role-based access control, and file handling (Multer/Cloudinary).

## 2. Logical Flow

### Request Handling
1. **Routing**: Incoming requests are captured by Express and directed to the appropriate route file (e.g., `authRoutes.js`).
2. **Middleware**: Requests often pass through middleware:
    - `requireSignIn`: Validates JWT from the `Authorization` header.
    - `isAdmin`: Ensures the user has administrative privileges.
    - `upload`: Handles multipart/form-data for file uploads to Cloudinary.
3. **Controller**: The controller executes business logic, interacts with the database via Mongoose, and prepares a JSON response.
4. **Response**: A standardized response object `{ success: boolean, message: string, data?: any }` is sent back to the client.

### Investment Logic (Gateway Integrated)
When a user invests in a project:
1. **Initiation**: The `investInProject` controller validates the amount and project status.
2. **Pending State**: It creates a `Payment` record with status `pending` and type `Investment`. No financial data is updated in the database at this point.
3. **Gateway Redirection**: The system initiates an SSLCommerz session and returns a `GatewayPageURL` to the frontend.
4. **User Payment**: The user is redirected to the SSLCommerz demo gateway to complete the payment.
5. **Verification & Finalization**: Upon redirection back to the backend (Webhook), the system verifies the transaction with SSLCommerz. If valid, the `investmentService` executes finalization logic within an atomic transaction:
    - Updates the `Project` model (incrementing `raised` and adding user to `invested`).
    - Updates the `User` model (incrementing `totalInvestment` and adding project to `projects`).
    - Updates `Payment` status to `confirmed`.

## 3. Atomicity and Consistency

The system ensures data integrity through several mechanisms:

### Database Transactions & Service Layer
The system uses a centralized `withTransaction` helper in `helpers/transactionHelper.js` combined with a specialized `Service` layer to ensure atomicity for multi-document updates that occur AFTER gateway confirmation:
- **`finalizeInvestment` (Investment Service)**: Executed via webhook after successful payment. Atomically updates Project raised total, User investment history, and Payment status.
- **`finalizeReturnDistribution` (Distribution Service)**: Executed via webhook after admin successfully pays for the return pool. Atomically updates multiple user balances, updates individual investment payment records, creates a `ReturnBatch`, and updates project statistics.

This separation ensures that no financial update occurs until the payment gateway has confirmed the receipt of funds, preventing inconsistent states between the bank and the database.

### Schema Validation
Mongoose schemas provide consistency by enforcing data types, required fields, and unique constraints (e.g., unique email in `User.js`, unique transaction IDs).

### Input Validation
Controllers perform manual validation to ensure required fields are present and data is logically sound (e.g., positive investment amounts, valid project IDs) before attempting database operations.

## 4. API Reference

### Bulk Return Distribution (`POST /api/admin/return-distribute`)
- **Description**: Distributes returns to investors. Supports Proportional and Flat Amount modes.

### Advanced Admin Dashboard (`GET /api/admin/dashboard`)
- **Description**: Provides platform-wide analytics including total users, active/closed projects, total invested capital, total returns distributed, and investment type breakdown.

### Bulk Project Closure (`POST /api/admin/bulk-project-closure`)
- **Description**: Closes a project and optionally distributes a final return batch atomically.
- **Request Body**:
    ```json
    {
      "projectId": "67b0496845217462cc28d712",
      "distributeFinal": true,
      "finalAmount": 10000,
      "returnType": "full",
      "rewardTier": "Revenue"
    }
    ```

### User Dashboard (`GET /api/user/dashboard`)
- **Description**: Detailed investor dashboard with total invested, total returned, active/closed investment counts, combined ROI, projected total returns, and individual investment history (including ROI per project and running duration).

---


### 1. Get All Payments
- **Method**: `GET`
- **Path**: `/all`
- **Auth**: Admin Required

### 2. Search Payments by Project ID
- **Method**: `POST`
- **Path**: `/project/:id`
- **Auth**: Admin Required
- **Note**: Replaces the previous GET method for enhanced security/search requirements.

---

## Admin Endpoints ( `/admin` )

### 1. Cloudinary Usage Stats
- **Method**: `GET`
- **Path**: `/cloudinary-stats`
- **Auth**: Admin Required
- **Response (Success)**:
```json
{
  "success": true,
  "message": "Cloudinary usage statistics fetched",
  "stats": {
    "total_resources": 150,
    "storage_usage": "25.40 MB",
    "storage_limit": "25600.00 MB",
    "plan": "Free",
    "bandwidth_usage": "5.10 MB"
  }
}
```

### 2. Detailed Cloudinary Stats (Orphan Detection)
- **Method**: `GET`
- **Path**: `/detailed-stats`
- **Auth**: Admin Required
- **Description**: Fetches all Cloudinary assets and compares them with database records to identify "orphaned" files (files that exist in Cloudinary but are not referenced in the DB).
- **Response**:
```json
{
  "success": true,
  "resources": [...],
  "total": 150,
  "orphansCount": 12
}
```

### 3. Bulk Return Distribution
- **Method**: `POST`
- **Path**: `/return-distribute`
- **Auth**: Admin Required
- **Body**:
```json
{
  "projectID": "ObjectId",
  "rewardTier": "Revenue | Profit Share",
  "totalAmount": 10000,
  "mode": "proportional | flat"
}
```
- **Description**: Refactored to external gateway flow. System calculates distribution shares, creates a `pending` payment of type `Return` with metadata, and initiates an SSLCommerz session.
- **Result**: Returns a `url` for the admin to pay the total distribution amount. Financial updates occur only after gateway confirmation.

### 4. Project Dashboard
- **Method**: `GET`
- **Path**: `/project-dashboard/:projectId`
- **Auth**: Admin Required
- **Response**: Detailed project stats, investor list, and financial aggregation.

### 5. Get Payments by Project
- **Method**: `POST`
- **Path**: `/payment-project/:projectId`
- **Auth**: Admin Required
- **Body**: `{}` (Empty body, filter by param)
- **Response**: List of payment records with status and user details.

### 6. Get Project Return Batches
- **Method**: `GET`
- **Path**: `/return-batches/:projectId`
- **Auth**: Admin Required
- **Response**: List of all return distributions made for this project.

---

## User Endpoints ( `/user` )

### 1. Get User Profile: `GET /get-user/:id` (Auth Required)
### 2. Update Profile: `PUT /update-user/:id` (Auth/Multipart)
### 3. Get All Users: `GET /get-all-users` (Admin Required)
### 4. Delete User: `DELETE /delete-user/:id` (Admin Required)

---

## 5. Environment Configuration

To run the InvestMate backend properly, ensure the following environment variables are set in your `.env` file:

### Core & Database
- `MONGODB_URI`: Connection string for MongoDB.
- `PORT`: Server port (default: 5000).
- `JWT_SECRET` / `JWT_REFRESH_SECRET`: Secrets for authentication tokens.

### External Services
- **Cloudinary**: `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`.
- **SSLCommerz (Sandbox/Demo)**:
    - `SSLCOMMERZ_STORE_ID`: Your Store ID (Use `testbox` for demo).
    - `SSLCOMMERZ_STORE_PASSWORD`: Your Store Password (Use `qwerty` for demo).
    - `SSLCOMMERZ_IS_SANDBOX`: Set to `true` for sandbox, `false` for production.

### URLs
- `API_URL`: The base URL of your backend (used to construct webhook redirection links).
- `FRONTEND_URL`: The base URL of your frontend (used to redirect users after payment success/fail).

---

## 6. Webhook Endpoints ( `/webhooks` )

### 1. Payment Webhook/Callback: `POST /payment`
- **Description**: Primary entry point for SSLCommerz redirects (Success/Fail/Cancel) and IPN notifications.
- **Route Support**: Supports `/payment/success`, `/payment/fail`, `/payment/cancel`, and `/payment/ipn` (aliased to the same controller).
- **Responsibility**:
    1. **Verification**: Verifies the transaction authenticity using `sslCommerzHelper.validateSSLCommerzPayment`.
    2. **Atomic Finalization**: Triggers `investmentService` or `distributionService` within a transaction.
    3. **Idempotency**: Checks if the payment is already `confirmed` or `completed` to prevent re-processing.
    4. **Robust Updates**: Uses atomic MongoDB operators (`$inc`, `$push`) via `findByIdAndUpdate` to ensure data consistency even with complex document structures.
- **Redirection**: Automatically redirects the browser back to `FRONTEND_URL` (e.g., `/payment/success?tran_id=...`).

## 7. Advanced System Infrastructure

### 7.1 Redis Caching & Queue Layer (Optional)
The system uses Redis via `ioredis` to cache high-traffic dashboard data. **Note: Redis is currently disabled to simplify deployment.**
- **Admin Dashboard**: Cached for 1 hour when Redis is enabled.
- **User Dashboard**: Cached globally per user for 30 minutes when Redis is enabled.
- **Utility**: `helpers/cacheHelper.js` provides centralized invalidation logic, safely checking `REDIS_ENABLED`.

### 7.2 Notification Engine (Hybrid Workflow)
Transactional notifications use a hybrid approach based on the `REDIS_ENABLED` setting:
- **With Redis**: `notifications` are offloaded to **BullMQ** workers for background processing,Managing retries and rate limiting.
- **Without Redis (Current Deployment)**: Notifications are sent **directly (synchronously)** via `emailService`. This ensures reliable delivery without requiring a Redis instance.
- **Implementation**: Managed transparently through the `notificationQueue` proxy in `queues/notificationQueue.js`.

---

## 8. Strategic Recommendations for Evolution

1. **Centralized Request Validation**: Transition to `Joi` or `Zod` schemas for strict `req.body` enforcement.
2. **Automated E2E Integration Testing**: Convert the manual QA suite into a standard `Jest` test suite.
3. **Caching Expansion**: Implement caching for project lists and individual project details.
4. **Real-time Gateway Monitoring UI**: Build a frontend component to visualize the data from `/api/admin/orphaned-sessions`.
