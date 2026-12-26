# BilliardXchange: rules and build plan

A marketplace like Poshmark for pool gear. `prototype/index.html` is a working prototype of every rule below. It has no server: data is saved in the browser, and listings, sellers, shops, and replies are samples.

## What is here
- `prototype/index.html`: the clickable prototype
- `wrangler.jsonc`: Cloudflare hosting settings. Build with `npm run build`, deploy with `npx wrangler deploy`
- `worker/index.js`: adds the photo, title, and price to shared listing links
- `src`, `index.html`, `public`: the website (`npm install`, then `npm run dev`)
- `src/privacy.js`: the privacy policy. Update it before the site collects, shares, or stores anything new
- `src/filters.js`: cue, shaft, and case filters. The newest `find_cues` in `supabase/migrations` has the same rules for the database
- `tests/cleanvideo.mjs`: checks that hidden location data is removed from videos
- `worker/mail.js`: sends emails about listings every minute. It needs two secrets in Cloudflare, `SUPABASE_SECRET_KEY` and `RESEND_API_KEY`
- `tests/mail.mjs`: checks those emails
- `tests/previews.mjs`: checks the previews for shared links
- `tests/e2e/run.sh`: walks through the site as a seller, reviewer, and visitor on a local database
- `supabase/migrations`: the real database, covering accounts, listings, photos and videos, and review
- `supabase/tests/run.sh`: checks the rules in a throwaway local Postgres

Domain: registered at GoDaddy. Website host: Cloudflare. Accounts, database, and files: Supabase. Sign-in: email and Google.

## Decided
- **Categories:** cues, shafts, cases, tips, chalk, gloves, extensions, accessories.
- **Review:** a team member approves every listing before it goes live. Reviewers cannot approve their own listings. Admins can.
- **Selling fee:** 10% of the first $2,000, then 6% of the part above it, with a $3.50 minimum. Paid by the seller. An admin can set a special fee or shipping charge for one listing.
- **Shipping, regular sales:** the seller sets the charge on cues, shafts, and cases at any price, and on anything at $200 and up. Everything else is $7.99 flat. The buyer pays it. Insurance is required at $200 and up.
- **Vendors:** only approved vendors and admins can sell. People apply at `/apply`, and an admin approves, declines, or pauses them on the Review desk. Approved vendors show at `/vendors`, and the public sees their shop name. Pausing takes their listings off the site.
- **Seller details:** first and last name, phone, city, state, and 18 or older, asked once, on the vendor application. Only the seller and admins can see them. The public sees a first name, last initial, and state. A city shows only on listings with local pickup. ID, birth date, SSN, and bank details are left to Stripe.
- **Optional cue questions:** joint protectors, handle, inlays, pin material, ferrule, and the weight and length of each piece. Buyers see "Not provided". Shaft listings still need all of them that apply.
- **Local pickup:** the seller picks shipping only, shipping or pickup, or pickup only, and gives a city and state. Pickup-only items have no shipping charge and no BX Inspection.
- **Chalk and tips:** short form. One photo, no video, no BX Inspection, optional description. Flaws are only asked for when opened or partly used.

### BX Inspection

The service was called BX Escrow at first. Do not use "escrow" anywhere people can see it. The database column is still `seller_pays_escrow`.
- Mainly for the buyer, added at checkout. Sellers can request it too.
- $200 flat, never refunded. Covers hands-on inspection, video for the buyer, repackaging, and insured shipping out (charged separately).
- The seller pays shipping to BilliardXchange. The buyer pays insured shipping from BilliardXchange.
- It is not authentication of any kind.
- Clean inspection: the sale is final and the item ships. The buyer cannot decline.
- Undisclosed issue: the buyer can keep it, negotiate a lower price, or decline. If declined, the seller pays return shipping.
- Allowed differences: weight 0.1 oz, length 1/8 inch, tip diameter 0.1 mm.

### Cue descriptions
- Joint protectors yes/no, number of shafts.
- Butt: weight, length, rolls straight, scratches, dents.
- Butt materials: forearm wood (up to two), veneer colors, handle wood or wrap type, inlay materials.
- Joint: joint material, pin type, pin material.
- Each shaft: material (maple, kielwood, carbon fiber, or other), weight, length, tip diameter, tip type, ferrule material, rolls straight, scratches, dents.
- If a piece does not roll straight: is it just joint lift? For shafts, if not, is it just tip lift?
- A photo of every disclosed flaw. Videos are optional, up to 30 seconds each: one of the item, and one of each piece rolling.
- Ivory cannot be listed. "Natural material" is for parts nobody can identify. Sellers are not asked about ivory. The site blocks listings that mention it, and reviewers check photos.

### Repairs
- Every job is quoted for the type of cue and the repair, by a vetted shop.
- The customer sees one price. BilliardXchange's cut is paid by the shop.

## Assumed in the prototype, not confirmed
- When the seller requests BX Inspection, the seller pays the $200.
- The 10%/6% selling fee also applies to BX Inspection sales.
- Buyers can add BX Inspection at $200 and up.
- Payment is held until the buyer approves the item. Buyers have 3 days after delivery to approve it or report a problem. If they do neither, the seller is paid after 3 days. On BX Inspection orders, only shipping damage, wrong item, or a mismatch with the inspection report.
- Repair cut starts at 15%. BX Inspection shipping shows a $30 placeholder; use live carrier rates on the real site.

## Build order
1. Accounts, guided sell form, photo and video uploads, search, seller pages
2. Review desk: listing approval and BX Inspection
3. Offers, questions, repair requests
4. Payments, shipping, BX Inspection, after legal advice

## Open before launch
- Legal: holding buyers' money, seller terms, ivory found during an inspection
- Name: web address and trademark
- Seller card on file, for return shipping
- Which materials count as wrong when the team cannot be sure
