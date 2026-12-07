# Zeta Clinic CRM

Clinics ke liye ek hi app: **Leads CRM** (Facebook / Instagram / Google / call), **Patients**, **Appointments**, **Follow-up reminders (7 din / 15 din / 1 mahina)**, **WhatsApp automation (Getgabs)** aur **dashboards**. Ek hi app se kai clinics chal sakte hain; har clinic ka data alag rehta hai.

- Frontend: plain HTML / CSS / JS (`web/`), koi build step nahi. Netlify par seedha chalta hai.
- Backend: Supabase (Postgres + login + Row Level Security), saara logic `supabase/schema.sql` mein.
- WhatsApp: abhi **Sheet bridge** (`web/bridge/SheetBridge.gs`) → Google Sheet → Getgabs. Getgabs API milte hi direct.

---

## Setup (ek baar, ~20 minute)

### Step 1: Database banao (Supabase)
1. supabase.com → apna project `zeta-clinic-crm` kholo.
2. Left menu **SQL Editor** → **New query**.
3. Is repo ki `supabase/schema.sql` file ka **pura** text paste karo → **Run**. "Success" aana chahiye.
4. Phir ek aur **New query** → `supabase/cron.sql` paste → **Run**. (Ye har 5 minute mein reminders queue karta hai.)
   - Agar error aaye ki `pg_cron` nahi hai: **Database → Extensions** → `pg_cron` search → Enable → phir dobara Run.

### Step 2: Login settings
1. **Authentication → Sign In / Providers → Email**: ON rehne do.
2. Shuru mein aasaani ke liye **"Confirm email"** OFF kar sakte ho (warna har naye user ko email confirm karna padega).
3. **Authentication → URL Configuration → Site URL**: apni Netlify site ka link (Step 3 ke baad).

### Step 3: App live karo (Netlify)
1. netlify.com → **Add new site → Import an existing project → GitHub** → `zeta-clinic-crm` chuno.
2. Build command: khaali. Publish directory: `web` (ye `netlify.toml` mein pehle se set hai).
3. **Deploy**. Jo link mile (jaise `https://zeta-clinic-crm.netlify.app`) wahi app hai.
4. Phone par link kholo → browser menu → **Add to Home screen** = app ban jata hai.

> `web/js/config.js` mein Supabase URL aur publishable key pehle se daale hue hain. Ye key public hoti hai; data Row Level Security se surakshit hai. **service_role key kabhi kahin mat daalna.**

### Step 4: Pehla account (aap = Zeta Super Admin)
1. App kholo → **Account banao** → apna email + password.
2. "Apna clinic set karein" screen aayegi → clinic ka naam, branches (naam + Google Maps link), doctor → **Clinic banao**.
3. Khud ko **Zeta Super Admin** banane ke liye Supabase **SQL Editor** mein ek baar chalao (email apna):
   ```sql
   update profiles set role = 'superadmin' where email = 'aapka@email.com';
   ```
   Ab app mein **Zeta Admin** menu dikhega: saare clinics, plan, licence date, ON/OFF.

### Zeta Admin panel (sirf Super Admin)
Link: apni app ka link + `admin.html` (jaise `https://zeta-clinic-crm.netlify.app/admin.html`).

| Section | Kya kar sakte ho |
| --- | --- |
| Overview | Clients, MRR, users, leads, WhatsApp; kahan dhyan dena hai; licence khatam hone wale |
| Clients | Search / filter, naya client, edit, plan, monthly fee, licence +1 / +3 / +12 mahina, ON/OFF, keys badlo, CRM kholo, delete (naam likh kar confirm) |
| Users | Saare clients ke users, naya user (koi bhi clinic + role), role / clinic badlo, password reset email, delete |
| Payments & licence | Payment likho, licence apne aap aage badhe, due list, history, Excel |
| System health | Har client ka Sheet bridge, atke messages, fail WhatsApp |
| Announcement | Saare clients ke CRM mein upar message |
| Audit log | Har admin kaam ka record |
| Super admins | Dusre super admin jodna |

### Step 5: Naya client (clinic) jodna
- Client ka owner app ka link khol kar **Account banao** karega aur apna clinic set karega. Wo aapke Zeta Admin page par dikh jayega.
- Uske staff: owner **Settings → Staff → Staff add** se email daale, phir staff usi email se **Account banao** kare.

---

## WhatsApp (Getgabs) jodna: Sheet bridge
1. Ek Google Sheet kholo → **Extensions → Apps Script**.
2. `web/bridge/SheetBridge.gs` ka code paste karo. Upar ki 3 lines app ke **Settings → WhatsApp connector** page se copy karo (URL, publishable key, bridge key).
3. Toolbar mein **setupBridge** chuno → **Run** → Allow.
4. Har template ka apna tab banega (WA Lead Welcome, WA Appointment Confirm, WA Appointment 1 Day, WA Appointment 2 Hr, WA Follow-up, WA Missed).
5. Getgabs mein **har tab** ke liye Google Sheet automation: trigger **New row**, number column **Phone with 91**, apna approved template, variables map karo (Patient / Lead Name, Date, Time, Branch, Choose Clinic Location).

Kaunsa message kab jata hai (Settings → Clinic & reminders se ON/OFF):

| Message | Kab |
| --- | --- |
| Nayi lead: welcome | Lead aate hi (call, missed call, form). Ek number par 24 ghante mein ek hi baar |
| Appointment confirm | Appointment book hote hi |
| Appointment: 1 din pehle | Ek din pehle, set kiye time par (default 10 AM) |
| Appointment: 2 ghante pehle | Appointment se 2 ghante pehle |
| Follow-up: 1 din pehle | Follow-up date se ek din pehle (7 / 15 din / 1 mahina / custom, repeat bhi) |
| Missed appointment | Status "No-show" karte hi |

## Ad numbers par call / missed call → lead + WhatsApp (MacroDroid)
1. App → **Settings → Tracked numbers → + Number**: ad wala number, naam (jaise "Facebook Ad - Indore"), platform, branch.
2. Us number par tap → **MacroDroid setup**: URL, headers aur body copy-paste karne layak milte hain, saath mein **Test call** button.
3. Client 2 (ya zyada) numbers par ad chalaye: har number ko add karo. Dual SIM phone mein har SIM ka alag macro, har macro ki body mein uska apna number. CRM call aate hi samajh jata hai ki lead kis ad / branch ki hai.

## Facebook / Instagram / Google lead forms
Make, Pabbly ya Zapier mein "new lead → HTTP POST" banao. URL, headers aur body **Settings → WhatsApp connector** page par ready hain (`rpc/capture_lead`).

---

## Folder
```
web/                 app (Netlify par yahi publish hota hai)
  index.html
  css/app.css
  js/config.js       Supabase URL + publishable key
  js/db.js           data layer (Supabase + demo mode)
  js/app.js          saari screens
supabase/schema.sql  tables, security, reminders, leads, bridge functions
supabase/cron.sql    har 5 minute reminder job
web/bridge/SheetBridge.gs  Google Sheet bridge for Getgabs
```

Demo dekhne ke liye (bina login, sample data): app link ke aage `?demo=1` lagao.

## Upcoming
Payments / UPI link, pharmacy, lab, EMR / prescription, patient app, Getgabs API direct, Meta WhatsApp Cloud API.

## Calendar + Online booking (v3)
1. Supabase → SQL Editor mein `supabase/fix_04_calendar.sql` (ya `7_calendar.sql`) run karein — ek baar.
2. App → **Settings › Calendar & booking**: slot (default 30 min), har branch ki timings, lunch break set karein.
3. Wahi se **booking link** copy karein (`book.html?c=<code>`) — Instagram bio / Google profile / WhatsApp par daalein.
4. Patient link kholke khali slot book karega → Calendar mein "Online" tag ke saath dikhega, Leads CRM mein "Online booking" source, aur confirm WhatsApp apne aap.
5. Chhutti / doctor leave: **Calendar › Time block**.

## WhatsApp: Getgabs API direct (v4)
1. Supabase → SQL Editor mein `supabase/fix_05_getgabs_api.sql` (ya `8_getgabs_api.sql`) run karein.
2. App → **Settings › WhatsApp connector › Getgabs API (direct)**: API key, Campaign ID, Template API URL bharein → Save.
3. Har CRM message ke saamne Getgabs ka approved template naam likhein (variables ka order check karein).
4. **Test bhejo** → Getgabs ka asli jawab dikhega. WhatsApp aa gaya to **Getgabs API chalu karo**.
Supabase har minute (pg_cron + pg_net) line wale messages Getgabs API ko bhejta hai. API key sirf database mein rehti hai.
