# Deploying as a Website (Free)

This is a static site (HTML/CSS/JS only, no server needed), so it can be hosted for free on any static hosting platform.

## Option 1: GitHub Pages (Recommended)

1. Create a GitHub repository and push your code:
   ```bash
   cd "Fake Text"
   git init
   git add -A
   git commit -m "Initial commit"
   git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO.git
   git push -u origin main
   ```

2. Go to your repo on GitHub → **Settings** → **Pages**

3. Under **Source**, select **Deploy from a branch** → **main** → **/ (root)** → **Save**

4. Your site will be live at `https://YOUR_USERNAME.github.io/YOUR_REPO/` within a minute

**Free tier:** Unlimited for public repos.

---

## Option 2: Netlify

1. Go to [netlify.com](https://www.netlify.com/) and sign up (free)

2. **Drag-and-drop deploy:** From the dashboard, drag your entire `Fake Text` folder onto the deploy area — done

3. **Or connect GitHub:** Link your repo and Netlify auto-deploys on every push

**Free tier:** 100 GB bandwidth/month, custom domains.

---

## Option 3: Vercel

1. Go to [vercel.com](https://vercel.com/) and sign up (free)

2. Click **New Project** → **Import Git Repository** → select your repo

3. Framework preset: **Other** (no build step needed)

4. Click **Deploy**

**Free tier:** 100 GB bandwidth/month, custom domains.

---

## Option 4: Cloudflare Pages

1. Go to [pages.cloudflare.com](https://pages.cloudflare.com/) and sign up (free)

2. Click **Create a project** → **Connect to Git** → select your repo

3. Build settings: leave everything blank (no build command, output directory is `/`)

4. Click **Deploy**

**Free tier:** Unlimited bandwidth, custom domains.

---

## Custom Domain (Optional)

All four platforms support free custom domains. You'll need to:

1. Buy a domain (Namecheap, Cloudflare Registrar, etc.)
2. Add it in your hosting platform's dashboard
3. Update your domain's DNS records as instructed

Cloudflare Registrar offers domains at cost (no markup).
