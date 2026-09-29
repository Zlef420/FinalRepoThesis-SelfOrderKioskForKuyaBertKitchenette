# Local API contract

All paths use `/api`. JSON responses return the resource directly; errors are `{error: "message"}` with an appropriate HTTP status. Money is **integer centavos**. Dates are ISO strings, daily order numbering uses Asia/Manila. Authentication uses an HttpOnly SameSite=Strict cookie; mutations require JSON and same-origin validation. No cloud services, default passwords, or fake wallet payments.

## Public and authentication

- GET `/health`: `{ok:true}`
- GET `/setup`: `{required:boolean}`
- POST `/setup` `{email,password}`: creates the first admin only from localhost, returns `{user}` and a session cookie. Password minimum 10 characters. Other devices cannot claim initial setup.
- POST `/auth/login` `{email,password}`: `{user:{id,email,role}}` with cookie.
- GET `/auth/me`: `{user: {id,email,role} | null}`.
- POST `/auth/logout` `{}`: `{ok:true}`.
- GET `/products`: array of active products `{id,name,description,category,price,image,available}`. Public sees unavailable products too. `price` is centavos. Deleted products are excluded.
- GET `/ads`: array `{id,title,image}`.
- POST `/orders` `{requestId, diningOption:'Dine In'|'Take Out', notes, items:[{productId,quantity}], expectedTotal}`: atomically creates an unpaid cash order with server-calculated prices; requires valid unique requestId (UUID generated client-side with non-HTTPS fallback), returns an order. Repeated identical requestId returns original order; different content with same key conflicts. A price change vs expectedTotal returns 409.
- GET `/orders/:id?token=...`: public access to one order using its unguessable receiptToken, or staff cookie. Order `{id,number,businessDate,createdAt,diningOption,notes,status:'Waiting'|'In Progress'|'Done'|'Cancelled',paymentStatus:'Pending'|'Paid'|'Cancelled',total,receiptToken,items:[{id,productId,name,price,quantity,subtotal,prepared}],payment:null|{id,amount,tendered,change,method:'Cash',createdAt}}`.

## Staff (admin or cashier)

- GET `/orders`: newest first, array of full orders; optional `date=YYYY-MM-DD` filters businessDate.
- POST `/orders/:id/pay` `{tendered,expectedTotal?}`: atomically records cash payment and returns order; refuses changed totals, underpayment, cancelled orders, and conflicting repeat payments. Replaying the same tendered amount returns the existing paid order. The cashier sends `expectedTotal` to detect concurrent edits.
- PATCH `/orders/:id/status` `{status}`: returns order. Cannot mark Done until paid. Cancel only unpaid orders. Cancel/reactivate require admin; normal Waiting/In Progress/Done require either staff role.
- PATCH `/orders/:id/items/:itemId` `{prepared:boolean}`: returns order.
- POST `/orders/:id/items` `{requestId?,items:[{productId,quantity}]}`: adds items to unpaid active order and recalculates total transactionally. The cashier supplies a stable UUID `requestId` so retries do not duplicate additions. Paid/Done/Cancelled orders cannot receive new items.

## Admin only

- POST `/products` and PATCH `/products/:id`: `{name,description,category,price,image,available}` returns product. `image` is local `/images/...` or `/uploads/...` only. DELETE `/products/:id` soft deletes, `{ok:true}`.
- POST `/uploads` `{data: 'data:image/png;base64,...'}`: validates image magic/type, max 5 MB, saves locally, returns `{url}`. JPEG/PNG/WebP only.
- GET `/accounts`: array `{id,email,role}`. POST `/accounts` `{email,password,role}` returns account. PATCH `/accounts/:id` `{password}` resets password/revokes sessions. DELETE `/accounts/:id` returns `{ok:true}`; prevent self-delete and last admin removal.
- POST `/ads` `{title,image}` returns ad. DELETE `/ads/:id` returns `{ok:true}`.
- GET `/backup`: downloads a SQLite snapshot (authenticated); images remain in data/uploads and must be backed up too.

## Frontend shared modules

- `src/lib/api.js`: `api(path, options={})` fetch helper; `options.body` can be object; throws Error with `.status`. `money(centavos)`, `requestId()`, `uploadImage(file)` returns url; `usePolling(path, interval=4000)` returns `{data,error,loading,refresh}`.
- `src/context/AuthContext.jsx`: `useAuth()` returns `{user,loading,login(email,password),logout(),refreshUser()}`.
- `src/components/Receipt.jsx`: default `Receipt({order})` displays a printable order; `.receipt` is printable with `window.print()`.
- App routes: `/`, `/home`, `/review-order`, `/order-conf` (uses receipt saved in sessionStorage), `/login`, `/setup`, `/cashier-screen`, `/admin-page`.
- Staff pages are responsible for their own headers/navigation/logout. Use Tailwind existing orange brand; shared classes available `.btn`, `.btn-secondary`, `.btn-danger`, `.field`, `.panel`, `.page`, `.muted`, `.badge`, `.error-box`.
