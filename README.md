# StudySpace — Collaborative Exam Resource Sharing Platform

StudySpace is a collaborative exam preparation workspace where students organize their personal subjects into unlimited nested folders, upload PDFs/documents/links, and join **Spaces** to discover and browse each other's individual resource libraries without mixing files.

## Key Features

- **Unified Google Classroom-Inspired Dashboard**: View personal subjects, shared subjects, created Spaces, and joined Spaces in one clean workspace.
- **Personal Subject Libraries**: Create subjects with custom or built-in banners, unlimited nested folders/subfolders, breadcrumbs, and folder/resource move & rename.
- **Real Cloud File Storage**: Upload PDFs, DOC/DOCX, PPT/PPTX, images, TXT, and external URLs to private Supabase Storage (`study-resources`).
- **Separate Preview & Download**: Preview PDFs and images in a new browser tab via short-lived signed URLs, or download original files with preserved filenames.
- **Spaces (Individual Member Libraries)**: Create Spaces with unique Space IDs (e.g. `EXAM-8X29K`) and invitation links. Click any member in a Space to browse their shared subjects in read-only mode.
- **Selective Subject Sharing**: Share any subject with one or multiple Spaces without duplicating files, and stop sharing anytime.
- **Friends, Notifications & Search**: Search students by username, send/accept friend requests, receive real-time notifications, and search across subjects, Spaces, folders, and resources.
- **Security**: PostgreSQL Row Level Security (RLS) and private Storage policies ensure private subjects remain private and removed members immediately lose access.

---

## 1. Prerequisites

- **Node.js** (v18+ or v20+ recommended): [https://nodejs.org/](https://nodejs.org/)
- **Git**: [https://git-scm.com/](https://git-scm.com/)
- A free **Supabase** account: [https://supabase.com/](https://supabase.com/)
- A **GitHub** account: [https://github.com/](https://github.com/)

---

## 2. Install Dependencies

```bash
npm install
```

---

## 3. Create & Configure Supabase Project

1. Go to [https://supabase.com/dashboard](https://supabase.com/dashboard) and click **New Project**.
2. Wait for the database to finish provisioning.

### A. Run the Database & Storage SQL

1. Open **SQL Editor** in your Supabase Dashboard.
2. Copy the entire contents of [`supabase/schema.sql`](./supabase/schema.sql) and run it.
   - This creates all 11 tables (`profiles`, `spaces`, `space_members`, `subjects`, `subject_space_shares`, `folders`, `resources`, `recent_access`, `friend_requests`, `friendships`, `notifications`), indexes, triggers, RPC functions, RLS policies, and both Storage buckets (`study-resources` private bucket and `public-media` public bucket) with their storage policies.

### B. Configure Authentication Redirect URLs

1. Go to **Authentication > URL Configuration** in Supabase.
2. Set **Site URL** to your deployed GitHub Pages URL (e.g. `https://<your-username>.github.io/<repo-name>/`).
3. Under **Redirect URLs**, add:
   - `http://localhost:5173/**` (for local development)
   - `https://<your-username>.github.io/<repo-name>/**` (for GitHub Pages)
4. *(Optional for quick testing)* Under **Authentication > Providers > Email**, you can disable **Confirm email** if you want students to sign in immediately without email verification.

### C. Get Your Public Credentials

1. Go to **Project Settings > API**.
2. Copy:
   - **Project URL** (`VITE_SUPABASE_URL`)
   - **anon / public** key (`VITE_SUPABASE_ANON_KEY`)
   - **NEVER** use or expose the `service_role` key in frontend code!

---

## 4. Environment Variables & Local Run

Create a `.env` file in the project root (never commit `.env` to Git):

```env
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
```

Start the local development server:

```bash
npm run dev
```

---

## 5. Deploy to GitHub Pages (Automated via GitHub Actions)

1. Create a new repository on GitHub (e.g. `studyspace`).
2. Push this project to the `main` branch:
   ```bash
   git init
   git add .
   git commit -m "Initial commit: StudySpace platform"
   git branch -M main
   git remote add origin https://github.com/<your-username>/<repo-name>.git
   git push -u origin main
   ```
3. In your GitHub repository, go to **Settings > Secrets and variables > Actions** and add two **Repository secrets**:
   - `VITE_SUPABASE_URL` = your Supabase Project URL
   - `VITE_SUPABASE_ANON_KEY` = your Supabase anon public key
4. Go to **Settings > Pages** and set **Source** to **GitHub Actions**.
5. Re-run the workflow in the **Actions** tab (or push a new commit to `main`). Your site will be live at:
   `https://<your-username>.github.io/<repo-name>/`
