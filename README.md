# Self-Order Kiosk Setup Guide

This guide will help you set up and run the self-order kiosk system using React, Vite.js, Tailwind CSS, and Supabase.

## Prerequisites

Before starting, ensure you have:

- [Node.js](https://nodejs.org/) (v18 or higher) and npm installed
- A [Supabase account](https://supabase.io) (free tier works)
- A [PaymongoAccount] (https://paymongo.com) (for e-wallet payment)

## Setup Instructions

### 1. Install Dependencies

```bash
npm install
```

### 2. Create Supabase Project

1. Go to [Supabase Dashboard](https://supabase.io/dashboard)
2. Click "New Project"
3. Enter project name and password
4. Wait for database to initialize (≈2 minutes)
5. Go to **Settings → API** and copy:
   - `URL` (found under "Project URL")
   - `anon public` key (found under "API Keys")

### 3. Configure Environment Variables

1. Create a `.env` file in your project root
2. Add your Supabase credentials:

```env
VITE_SUPABASE_URL=your_project_url_here
VITE_SUPABASE_ANON_KEY=your_anon_key_here
VITE_PAYMONGO_SECRET_KEY=your_sk_test_key from paymongo.com "developers" section
```

### 4. Supabase Database Migration

Choose one of the following methods to set up your database.

#### Method 1: Supabase CLI (Recommended)

This project is configured for easy database setup using the Supabase CLI.

1.  **Install the Supabase CLI**

    If you don't have it, install it globally:
    ```bash
    npm install -g supabase
    ```

2.  **Log in to Supabase**

    Run the login command and follow the instructions in your browser:
    ```bash
    supabase login
    ```

3.  **Link Your Project**

    In your project's root directory, link your local code to your remote Supabase project. You'll need your project's reference ID from the Supabase dashboard (Settings -> General).
    ```bash
    supabase link --project-ref your-project-ref-here
    ```

4.  **Push Database Migrations**

    This single command will create all tables, functions, policies, and storage buckets by applying all the files in the `supabase/migrations` folder.
    ```bash
    supabase db push
    ```

5.  **Seeding Initial Data**

    The `supabase/seed.sql` file is set up to automatically assign the 'admin' role to a default user after the database is created or reset. If you need to change the default admin email, you can edit this file.

#### Method 2: Manual SQL Execution

If you prefer not to use the Supabase CLI, you can run the SQL scripts manually.

1.  Go to the **SQL Editor** in your Supabase project dashboard.
2.  Click **New query**.
3.  Copy the contents of the following files from the `supabase/migrations` directory and run them **in this specific order**:
    1.  `schema.sql` - Creates the database tables.
    2.  `bucket.sql` - Creates the storage buckets.
    3.  `get_user_role.sql` - Creates the function to check user roles.
    4.  `policies.sql` - Applies all security policies.
    5.  `functions.sql` - Creates any additional database functions.
4.  After running the migrations, copy the contents of `supabase/seed.sql` into the SQL Editor and run it to set up the initial admin user.

### 5. Start Development Server

```bash
npm run dev
```
