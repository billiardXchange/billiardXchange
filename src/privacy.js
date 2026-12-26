// The privacy policy. Update it, and the date, before the site starts to collect, share, or store anything new.
const MAIL = '<a href="mailto:support@billiardxchange.com">support@billiardxchange.com</a>', list = a => `<ul class="plain">${a.map(x => `<li>${x}</li>`).join('')}</ul>`;
export const PRIVACY = `<article class="stack doc"><h1>Privacy policy</h1><p class="mute">Last updated December 26, 2026</p>
<p>BilliardXchange is run by BilliardXchange LLC, a Wisconsin limited liability company (“we” or “us”). This page explains what we collect, why we need it, and who can see it. Questions? Write to ${MAIL}.</p>
<h2>What we collect</h2>${list([
  '<b>Your account:</b> your email address and password. Our sign-in provider stores the password in scrambled form, so we cannot read it.',
  '<b>Seller details:</b> your first and last name, phone number, city, state, and that you are 18 or older. We ask only if you apply to sell.',
  '<b>Your shop:</b> your shop name, description, and any photo you add for our vendors page.',
  '<b>Your listings:</b> photos, videos, descriptions, prices, and any pickup area you enter.',
  '<b>Your activity here:</b> items you save, sellers you follow, and anything you add to your profile.',
  '<b>Technical data:</b> the companies that run our site receive your IP address, browser type, and the pages you ask for, as with any website.',
  '<b>Messages:</b> anything you send to our support email.'])}
<h2>Who can see it</h2>${list([
  '<b>Everyone:</b> live and sold listings, your handle, and your profile. If you are an approved vendor, that includes your shop name, description, photo, and state. A city shows only if you add one to a listing for local pickup.',
  '<b>Our review team:</b> your listings, including drafts and ones that are not live.',
  '<b>Only you and our site admins:</b> your full name, phone number, email address, and the city in your seller details.',
  '<b>Only you, on the site:</b> the items you save and the sellers you follow. Admins can reach this data if they need to fix a problem.'])}
<p>We remove hidden location data from photos and videos before they are uploaded. A photo or video file can be opened by anyone who has its exact web address, even if the listing is no longer live, until the file is deleted.</p>
<h2>How we use it</h2>${list([
  'To run your account and show your listings.', 'To review vendor applications and listings, and to email or call you about them.', 'To prevent fraud, enforce our rules, and keep the site safe.', 'To answer you when you write to us.', 'To follow the law.'])}
<p>We do not sell your personal information, and we do not share it for advertising.</p>
<h2>Companies that help us</h2><p>These companies handle data for us so the site can work:</p>${list([
  '<b>Supabase:</b> accounts, the database, photos, and videos', '<b>Cloudflare:</b> delivers the website', '<b>Resend:</b> sends our emails, such as sign-up links and updates about your listings', '<b>GoDaddy and Microsoft:</b> our support email', '<b>Google Fonts:</b> the lettering on the site. Google receives your IP address when your browser loads it.'])}
<p>We may also share information if the law requires it, to protect someone from fraud or harm, or if the business is sold. A buyer of the business would have to honor this policy.</p>
<h2>Payments</h2><p>Checkout is not open yet, and we do not collect card or bank details. We will update this page before it opens.</p>
<h2>Cookies and tracking</h2><p>We do not use advertising or analytics trackers. Your browser stores a small file that keeps you signed in. Cloudflare may use a cookie to protect the site from attacks.</p>
<h2>How long we keep it</h2><p>We keep your information while you have an account. If you ask us to delete your account, we delete your personal information within 30 days, except what we need to keep for legal, tax, or fraud reasons. Copies in backups can take longer to clear.</p>
<h2>Your choices</h2>${list([
  'You can change your seller details and profile in <a href="/account">My locker</a>.', 'You can remove a listing at any time.', `You can ask for a copy of your information, or ask us to correct or delete it, at ${MAIL}. We may need to confirm it is you first.`, 'Depending on where you live, you may have other rights under state law. We will not treat you differently for using them.'])}
<h2>Safety</h2><p>We limit who can see private details and use encrypted connections. No website is perfectly secure. If a problem affects your information, we will tell you as the law requires.</p>
<h2>Age</h2><p>You must be 18 or older to sell. The site is not meant for children under 13, and we do not knowingly collect their information.</p>
<h2>Changes</h2><p>If we change this policy, we will update the date at the top. If the change is a big one, we will email people who have accounts.</p></article>`;
