# Purchase and loyalty rules

Amounts are whole MMK. A purchase must be positive. Each receipt earns points on its own gross amount before discounts. Only points accumulate. A purchase below the threshold is still a complete transaction. Points have no expiry and cannot be exchanged for cash.

## Calculation sequence

1. Load the current balance and current rates. Enter the gross amount.
2. Calculate earnings, add them to the opening balance, then find the maximum eligible redemption.
3. Offer zero by default and whole blocks up to the maximum. Calculate the discount, net amount and closing balance.
4. Show the preview without writes. On confirmation, reload the customer and rates under the write lock and recompute. Any mismatch requires another review. Write the order, ledger, balance and audit records together.

```js
const earned = Math.floor(gross / earningThreshold) * pointsPerThreshold
const available = previous + earned
const maximum = Math.min(
  Math.floor(available / redemptionBlock),
  Math.floor(gross / discountPerBlock)
) * redemptionBlock
const discount = redeemed / redemptionBlock * discountPerBlock
const net = gross - discount
const remaining = available - redeemed
```

Defaults are 10,000 MMK, 1 point, 10 points and 3,000 MMK respectively. The four rates must be positive integers. Changes require an administrator, confirmation and an audit event. Existing balances and recorded order rates stay unchanged.

Reject fractional, negative or unsafe values, incomplete blocks and requests above either limit. Exact coverage can yield zero payable. With 151,000 MMK and 10 points redeemed, earnings are 15 and net is 148,000 MMK.

## Acceptance cases at default rates

| Case | Previous | Gross MMK | Earn | Available | Maximum | Redeem | Discount MMK | Net MMK | Final |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 0 | 172,000 | 17 | 17 | 10 | 10 | 3,000 | 169,000 | 7 |
| 2 | 7 | 68,000 | 6 | 13 | 10 | 10 | 3,000 | 65,000 | 3 |
| 3 | 3 | 95,000 | 9 | 12 | 10 | 0 | 0 | 95,000 | 12 |
| 4 | 12 | 185,000 | 18 | 30 | 30 | 30 | 9,000 | 176,000 | 0 |
| 5 | 0 | 9,000 | 0 | 0 | 0 | 0 | 0 | 9,000 | 0 |
| 6 | 20 | 5,000 | 0 | 20 | 10 | 10 | 3,000 | 2,000 | 10 |

7. With 25 available, reject 15 because it is an incomplete block.
8. With 9 available, reject 10 because the balance is insufficient.
9. With 50 points and 2,000 MMK gross, reject 10 because 3,000 MMK exceeds the purchase.
10. Starting at zero, 54,000 MMK earns 5 and 68,000 MMK earns 6. The two independent purchases leave exactly 11 points.

## Corrections

Only administrators can adjust points or reverse purchases. Require a reason and confirmation. Manual credits and debits change the wallet independently of spending. A reversal restores redeemed points and deducts the original earnings. An insufficient balance records a review flag without changing financial data. Successful reversals keep the original amounts and add compensating entries. Completed purchases alone contribute to sales and loyalty totals. The reversal report shows original amounts by reversal date.
