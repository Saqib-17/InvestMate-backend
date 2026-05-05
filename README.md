InvestMate Backend API
Project Overview

InvestMate is a secure and enterprise-grade crowdfunding investment platform backend, designed to manage project funding, investor portfolios, and return distributions with a strong emphasis on financial integrity, atomicity, and scalability.

The platform supports complex financial operations, such as proportional profit-sharing, revenue-based returns, and bulk project closures, while maintaining zero data inconsistency by leveraging MongoDB transactions and strict validation rules.

Tech Stack

Runtime: Node.js

Framework: Express.js

Database: MongoDB with Mongoose ORM (Replica Set for transaction support)

Authentication: JWT with access and refresh token rotation

Storage: Cloudinary for image and asset management

Queueing / Background Jobs: BullMQ & Redis (Optional - Supports direct fallback)

Security: Helmet, CORS, rate limiting, bcrypt password hashing

Logging & Monitoring: Winston or equivalent

Features
1. Investment Management

Project Lifecycle: Projects progress from Draft → Active → Funded → Closed.

Tiered Rewards: Supports Revenue-based fixed tiers and Profit-Sharing (Equity-like) models.

Wallet System: Tracks totalInvestment and totalReturned for every user.

Atomic Investments: Investment and project updates are performed atomically using transactions.

2. Financial Mechanics (Admin)

Return Distribution:

Proportional: Each investor receives a share proportional to their investment.

Flat: Each investor receives an identical fixed amount.

Bulk Project Closure:

Marks the project as closed.

Optionally distributes a final exit return to all investors.

Updates thousands of user investment records within a single transaction.

Return Batch Logging: Each distribution is logged with immutable records for auditing.

3. Analytics & Dashboards

Admin Dashboard: Real-time metrics on total capital raised, active investors, ROI, and distribution by tier.

User Dashboard: Personalized ROI tracking, projected returns, and investment history.

Cloudinary Analytics: Monitors asset usage and detects orphaned files to optimize storage costs.

Architecture & Workflow

The backend implements a layered architecture to separate responsibilities:

Diagram
graph TD
    Client -->|HTTP Request| Middleware
    Middleware -->|Validated| Routes
    Routes -->|Dispatch| Controller
    Controller -->|Business Logic| Services/Helpers
    Controller -->|Database Access| Models
    Models -->|Persistence| MongoDB

Key Components

Controllers: Parse requests, enforce validation, handle responses. Controllers delegate reusable logic to helpers or services.

Helpers / Services: Encapsulate business logic (e.g., ROI calculations, distribution computations).

Middleware:

authMiddleware: Validates JWTs and enforces role-based access.

uploadMiddleware: Handles secure file uploads to Cloudinary.

Transaction Helper (withTransaction):

Wraps any business operation in a MongoDB transaction.

Ensures atomicity: if a step fails, all changes are rolled back.

Financial System Handling

InvestMate prioritizes data integrity and safety over speed for financial operations.

1. Atomic Transactions & Service Layer
All financial mutations (investment, returns, project closure) are encapsulated in a specialized **Service Layer** (`services/`) and executed inside transactions.

Example workflow for investments (Gateway Integrated):
1. **Initiation**: User selects tier and amount. System creates a `pending` Payment and initiates an SSLCommerz session.
2. **Redirection**: User completes payment on the SSLCommerz gateway.
3. **Webhook Verification**: SSLCommerz notifies the backend. The system validates the authenticity of the transaction.
4. **Service Finalization**: `investmentService.finalizeInvestment` is triggered atomically:
    - Updates project `raised` total.
    - Updates user `totalInvestment` and portfolio.
    - Confirms the payment status.

### 2. Double-Entry Audit Logging
- **Payment**: Records all incoming investments and outbound return pools.
- **ReturnBatch**: Immutable record of distributed returns for a specific project.
- **ReturnDistribution**: Tracks detailed per-user payouts.

Ensures traceability and audit compliance.

3. Safety & Validation Mechanisms

Over-Distribution Prevention: Validates remainingReturnableAmount before processing returns.

Duplicate Action Prevention: Idempotency checks prevent re-running distributions.

Rounding & Precision: Uses toFixedNumber helper to avoid floating-point errors.

Validation: Amounts, IDs, and inputs are strictly validated.

API Structure & Usage
Base URL: /api/v1
Module	Endpoint	Method	Description
Auth	/auth/login	POST	Login and receive access/refresh tokens.
Projects	/project/create	POST	Create a fundraising project (Admin only).
Projects	/project/invest/:id	POST	Invest in a project (Atomic).
Admin	/admin/return-distribute	POST	Distribute returns to investors.
Admin	/admin/bulk-project-closure	POST	Close project and finalize accounts.
User	/user/dashboard	GET	Retrieve personalized financial stats.
Example: Distribute Return

POST /api/admin/return-distribute

{
  "projectId": "65d4a3bff0a6f1c123456789",
  "amount": 50000,
  "returnType": "partial",
  "rewardTier": "Revenue",
  "mode": "proportional"
}

Setup & Maintenance
Prerequisites

Node.js v18+

MongoDB v4.4+ (Replica Set required for transactions)

Redis (Optional - Used for job queues and caching; defaults to direct execution if absent)

Cloudinary account for asset management

Installation
git clone <repository_url>
cd investmate-backend
npm install

Configuration

Create a .env file with:

PORT=8080
MONGODB_URI=mongodb://localhost:27017/investmate
JWT_SECRET=your_secret_key
CLOUDINARY_CLOUD_NAME=your_cloud_name
CLOUDINARY_API_KEY=your_api_key
CLOUDINARY_API_SECRET=your_api_secret
ADMIN_EMAIL=admin@example.com

# SSLCommerz Configuration
SSLCOMMERZ_STORE_ID=testbox
SSLCOMMERZ_STORE_PASSWORD=qwerty
SSLCOMMERZ_IS_SANDBOX=true

# API & Frontend URLs
API_URL=http://localhost:5000
FRONTEND_URL=http://localhost:3000

Running
npm run dev

Contribution Guidelines
Financial Integrity Rules

Never update financial data without withTransaction.

Always pass the { session } object to every DB operation inside a transaction.

Use toFixedNumber or integer-based math for currency computations.

Maintain backward compatibility for all API responses.

Extending Functionality

Add a route in routes/.

Implement controller logic in controllers/.

For any operation that involves money:

Simulate transactions in a local test environment.

Confirm atomicity and idempotency.

Log return batches for auditability.

Testing & Verification

Use unit tests and integration tests for controllers, helpers, and financial flows.

Ensure admin and user roles are properly enforced.

Verify all critical operations for atomicity and consistency.