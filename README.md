# Sahig Design and Construction: new homepage

The new sahig.ca: the website and its lead center. Not live yet.

## See it on your computer

Double-clicking `index.html` will not work. With Node 20 or newer installed, run this in the folder and open http://localhost:3000:

    npm install
    npm start

## Lead center

The estimate form saves each request and emails it. Sign in at `/admin/leads` to see the current leads, change their status, search, remove a lead for good, download a spreadsheet, and choose who gets the emails.

Leads are stored in the same Supabase database as the previous sahig.ca, so earlier leads show too. Nothing secret is in this repository. The settings are listed in `.env.example` and are entered in Hostinger:

| Setting | What it is |
| --- | --- |
| `ADMIN_PASSWORD` | Password for the lead center. Without it nobody can sign in. |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | The lead database |
| `RESEND_API_KEY` | Sends the lead emails |
| `LEAD_RECIPIENT_EMAILS` | Who gets them, until this is changed in the lead center |
| `DELIVERY_SITE_URL` | Web address of the Sahig Delivery website. Its form can send leads here only once this is set. |
| `LEAD_FROM_EMAIL` | Sender address. Resend only delivers to other people once sahig.ca is verified there. |

On Hostinger, import this repository as a Node.js app: type Express, entry file `server.js`, no build script, Node 22. Do not choose the static website option, because the form and lead center need the server. `npm test` checks both.

Leads from the Sahig Delivery website arrive here too. Each lead shows its business, and the list can be filtered. In the database a delivery lead's message starts with `[Sahig Delivery]`; every other lead is Design and Construction.

Customers can attach up to 6 photos. The page makes them smaller and removes their location data, and they are kept in a private Supabase storage bucket, `lead-photos`, which the server creates with the first photo. Only a signed-in person can open them. They are attached when a lead is emailed to a project manager, and erased with Remove.

With `LEAD_FROM_EMAIL` set, customers get an automatic reply, at most once a day per address. It contains nothing the visitor typed.

Send to manager emails a lead with your notes to a project manager and shows who has it. Project managers are added in the lead center. That list and the notes are kept in the `lead_center` table. Run `database/lead-center.sql` once in Supabase to create it; until then the lead center shows the steps.

Completed leads leave the current list and stay under Completed. Remove erases a lead from the database.

## What is here

| Path | What it holds |
| --- | --- |
| `index.html` | Page text, portfolio, search data |
| `style.css` | Colours, type, layout |
| `quote.js` | The estimate form, on the homepage, `/book` and `/property-managers-realtors`, and the bid form on `/invite-to-bid/form`. Phones get one part of the form at a time |
| `app.js` | Finish picker, portfolio filters and viewer, process steps, map |
| `scene.js` | The drawing-to-finished-home 3D animation |
| `portfolio/` | Photos and drawings of projects |
| `photos/`, `img/` | Design illustrations, made with AI, not finished projects |
| `logo/`, `favicon.ico` | Logo files the page uses |
| `brand/` | Full logo set for print, social media and email |
| `server.js`, `lib/` | Web server, form and lead storage |
| `admin/` | The lead center page |
| `vendor/` | Three.js 0.185.0 (MIT licence, included) |

The homepage has no build step. The blog, About, booking and service pages, `sitemap.xml` and `robots.txt` are written by one script with no packages to install:

    python build/pages.py

- `build/articles/` holds one file per blog article. Add a file, run the script, and the article gets its page, a card on the blog and a line in the sitemap.
- `/book` is the page to link from Google, Facebook and Instagram, and the page every Free estimate button opens. `/book?service=Flooring` or `/book?space=Commercial` fills in the first answers. Its form is copied from `index.html`, so change the form there and run the script.
- `/property-managers-realtors` is the page our emails to property managers and realtors link to. Its text is in `build/pages.py` and it uses the same form.
- `/invite-to-bid` is the page for builders and `/invite-to-bid/form` is its form on one screen. Both are in `build/pages.py`. `readBid` in `lib/leads.js` reads the answers, and in the database the lead's message starts with `[Bid invitation]`.
- `build/areas.py` holds the city pages. Each needs its own text and real photos from that city.
- `build/services.py` holds the text of each service page. `pages.css` styles these pages.
- `lib/app.js` lists which folders and files are public. A new top-level folder has to be added there. `.htaccess` is only for plain hosting without Node; it makes `/blog`, `/about` and `/services/...` work without a trailing slash on Apache or LiteSpeed hosting such as Hostinger.

## Before it goes live

- Enter the settings above in Hostinger and send a test request through the form.
- Confirm permission for the project photos and client designs.
- Confirm the postal code.

Photos, logo and text belong to Sahig Floors and More Ltd. or their owners. Please do not reuse them without permission.
