# Shopcoholic project scope

Shopcoholic helps an owner and authorized staff keep customer records, record purchases, issue loyalty discounts and understand repeat business. It is a single-shop internal web application with one responsive desktop, tablet and phone interface. All money is MMK. Local display and reporting use Asia/Yangon.

## Users and access

| Capability | Administrator | Staff |
| --- | --- | --- |
| Dashboard | Full business totals, trends and rankings | Own activity and new customers |
| Find, register and edit customer contact details | Yes | Yes |
| View wallet, point movements and purchase frequency | Yes | Yes |
| Record purchases and redeem points | Yes | Yes |
| Browse and export transactions | All | Own operator history |
| Activate customers, adjust points or reverse purchases | Yes | No |
| Reports, customer insights and audit logs | Yes | No |
| Internal accounts and settings | Yes | No |
| Change own password | Yes | Yes |

Customers have no usernames, passwords, sessions or direct access. Only an administrator can create further internal accounts. At least one active administrator must remain.

## Modules

- **Dashboard** shows daily and monthly gross or net amounts as labeled, registration and loyalty totals, recent activity and shortcuts. The period selector controls purchase trends, registrations, point movements and the ten highest spenders by net purchases.
- **New Transaction** finds or registers an active customer, records positive gross MMK, optional invoice and remarks, previews eligible redemption and confirms an atomic purchase. [Business rules](BUSINESS_RULES.md) define the calculation.
- **Customers** supports normalized phone, name and customer code lookup. Profiles include contact details, optional birthday, status, creators, last purchase, loyalty balance, potential discount and histories. Administrators can see lifetime financial totals, change status and make reasoned point corrections.
- **Transaction History** includes every purchase, including purchases without point movement. Search, status, date, operator and customer filters, sorting, paging, details and Excel exports support reconciliation. An administrator can reverse a completed order with a reason. Review blocked attempts under Audit Logs.
- **Reports** covers daily and monthly purchases, customer purchase history, customer spending, earned and redeemed points, outstanding balances, discounts, adjustments, reversals and staff activity. Filters and totals apply to the complete selection. Excel export includes all matching rows.
- **Customer insights** ranks net spending, frequency and balances. Segments include recent registrations, inactive accounts, customers with a full redemption block and upcoming birthdays.
- **User Management** creates and edits internal users, roles, status and passwords. **Audit Logs** records authentication and business changes. **Settings** updates shop branding, contact information and future loyalty rates.

## Boundaries

No public or customer-facing portal, self-service lookup, shopping, inventory, product or barcode management, online payments, fulfillment, delivery, mobile app, accounting suite, marketing, marketplace or membership tiers. There is no separate cash redemption, point expiry or purchase carryover.
