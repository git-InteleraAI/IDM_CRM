import { API_BASE_URL } from "../../../lib/api.ts";
import { supabase } from "../../../lib/supabase.ts";

export const CLIENT_LOGO_BUCKET = "client-logos";

export interface Client {
  id: string;
  name: string;
  business_name: string;
  joining_date: string;
  location: string;
  monthly_reels_commitment: number;
  monthly_posts_commitment: number;
  contact_number: string;
  logo_url: string | null;
  status: "active" | "inactive";
  created_at: string;
  updated_at: string;
}

export interface CreateClientAccountInput {
  name: string;
  business_name: string;
  joining_date: string;
  location: string;
  monthly_reels_commitment: number;
  monthly_posts_commitment: number;
  email: string;
  password: string;
  contact_number: string;
  logo_file: File;
}

export interface CreateClientAccountResult {
  client: Client;
  login: {
    user_id: string;
    email: string;
    role: string;
  };
}

export interface UpdateClientInput {
  name?: string;
  business_name?: string;
  location?: string;
  contact_number?: string;
  monthly_reels_commitment?: number;
  monthly_posts_commitment?: number;
  status?: "active" | "inactive";
  logo_url?: string | null;
}

export interface AdminDashboardStats {
  total_clients: number;
  active_clients: number;
  inactive_clients: number;
  active_campaigns: number;
  total_leads: number;
  recent_activities: Array<{
    id: string;
    activity_type: string;
    description: string;
    created_at: string;
    lead_name: string;
    lead_phone: string;
  }>;
  upcoming_follow_ups: Array<{
    id: string;
    lead_id: string;
    reminder_at: string;
    note: string | null;
    status: string;
    lead_name: string;
    lead_phone: string;
  }>;
}

export interface ClientWorkspaceOverview {
  client: Client;
  campaigns: Array<{
    id: string;
    name: string;
    status: "active" | "paused" | "archived";
    sheet_url: string;
    spreadsheet_id: string;
    worksheet_gid: string | null;
    sync_interval_minutes: number;
    last_synced_at: string | null;
    created_at: string;
    updated_at: string;
  }>;
  total_campaigns: number;
  active_campaigns: number;
  total_leads: number;
  pending_leads: number;
  calendar_events: Array<{
    id: string;
    event_date: string;
    title: string;
    event_type: string;
    description: string | null;
    start_time: string | null;
    end_time: string | null;
  }>;
  calendar_events_count: number;
}

export interface ClientFormValidationResult {
  isValid: boolean;
  error: string | null;
}

/**
 * Validates all client creation inputs against business rules before uploading logos or contacting API.
 */
export function validateCreateClientInput(input: {
  name: string;
  businessName: string;
  location: string;
  contactNumber: string;
  email: string;
  password: string;
  joiningDate: string;
  reelsCommitment: number | string;
  postsCommitment: number | string;
  hasLogo: boolean;
}): ClientFormValidationResult {
  const name = (input.name || "").trim();
  const businessName = (input.businessName || "").trim();
  const location = (input.location || "").trim();
  const contactNumber = (input.contactNumber || "").trim();
  const email = (input.email || "").trim().toLowerCase();

  if (!input.hasLogo) {
    return { isValid: false, error: "Please select a client logo." };
  }

  if (name.length < 2 || name.length > 150) {
    return {
      isValid: false,
      error: "Client name must be between 2 and 150 characters.",
    };
  }

  if (businessName.length < 2 || businessName.length > 200) {
    return {
      isValid: false,
      error: "Business name must be between 2 and 200 characters.",
    };
  }

  if (!input.joiningDate || !input.joiningDate.trim()) {
    return { isValid: false, error: "Please select a joining date." };
  }

  if (location.length < 2 || location.length > 500) {
    return {
      isValid: false,
      error: "Location must be between 2 and 500 characters.",
    };
  }

  const reels = Number(input.reelsCommitment);
  const posts = Number(input.postsCommitment);
  if (
    !Number.isInteger(reels) ||
    !Number.isInteger(posts) ||
    reels < 0 ||
    posts < 0
  ) {
    return {
      isValid: false,
      error: "Monthly commitments must be valid non-negative numbers.",
    };
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (email.length < 5 || email.length > 254 || !emailRegex.test(email)) {
    return {
      isValid: false,
      error: "Please provide a valid email address (up to 254 characters).",
    };
  }

  if (input.password.length < 8 || input.password.length > 128) {
    return {
      isValid: false,
      error: "Password must be between 8 and 128 characters.",
    };
  }

  if (contactNumber.length < 7 || contactNumber.length > 30) {
    return {
      isValid: false,
      error: "Contact number must be between 7 and 30 characters.",
    };
  }

  return { isValid: true, error: null };
}

/**
 * Safely extracts the object storage path for the `client-logos` bucket.
 * Rejects non-logo bucket paths, traversal attempts, and malformed URLs.
 */
export function getStoragePathFromUrl(publicUrl: string): string | null {
  if (!publicUrl || typeof publicUrl !== "string") return null;

  try {
    const urlObj =
      publicUrl.startsWith("http://") || publicUrl.startsWith("https://")
        ? new URL(publicUrl)
        : new URL(publicUrl, "http://localhost");

    const pathname = decodeURIComponent(urlObj.pathname);
    const bucketMarker = `/${CLIENT_LOGO_BUCKET}/`;
    const markerIndex = pathname.indexOf(bucketMarker);

    if (markerIndex === -1) {
      return null;
    }

    const objectPath = pathname.slice(markerIndex + bucketMarker.length).trim();

    if (
      !objectPath ||
      objectPath.startsWith("/") ||
      objectPath.includes("..") ||
      objectPath.includes("\\")
    ) {
      return null;
    }

    const cleanPath = objectPath.split("?")[0].split("#")[0];
    return cleanPath || null;
  } catch {
    return null;
  }
}

async function getAccessToken(): Promise<string> {
  const { data, error } = await supabase.auth.getSession();

  if (error) throw error;

  const accessToken = data.session?.access_token;

  if (!accessToken) {
    throw new Error(
      "Your login session has expired. Please log in again."
    );
  }

  return accessToken;
}

export const clientService = {
  async getAllClients(): Promise<Client[]> {
    const { data, error } = await supabase
      .from("clients")
      .select(
        "id, name, business_name, joining_date, location, monthly_reels_commitment, monthly_posts_commitment, contact_number, logo_url, status, created_at, updated_at"
      )
      .order("created_at", { ascending: false });

    if (error) throw error;

    return (data ?? []) as Client[];
  },

  async deleteClientLogo(logoUrl: string): Promise<void> {
    const filePath = getStoragePathFromUrl(logoUrl);
    if (!filePath) {
      return;
    }

    try {
      const { error } = await supabase.storage
        .from(CLIENT_LOGO_BUCKET)
        .remove([filePath]);

      if (error) {
        console.warn(
          `Failed to delete logo file from storage: ${filePath}`,
          error.message
        );
      }
    } catch (err) {
      console.warn(`Error deleting logo from storage: ${filePath}`, err);
    }
  },

  async createClientAccount(
    input: CreateClientAccountInput
  ): Promise<CreateClientAccountResult> {
    const validation = validateCreateClientInput({
      name: input.name,
      businessName: input.business_name,
      location: input.location,
      contactNumber: input.contact_number,
      email: input.email,
      password: input.password,
      joiningDate: input.joining_date,
      reelsCommitment: input.monthly_reels_commitment,
      postsCommitment: input.monthly_posts_commitment,
      hasLogo: Boolean(input.logo_file),
    });

    if (!validation.isValid) {
      throw new Error(
        validation.error || "Please complete all required client details."
      );
    }

    // 1. Upload the client logo.
    const logoUrl = await this.uploadClientLogo(input.logo_file);
    let isDefinitiveBackendFailure = false;

    try {
      // 2. Get the authenticated admin's access token.
      const accessToken = await getAccessToken();

      // 3. Create the client and linked login account through FastAPI.
      const response = await fetch(`${API_BASE_URL}/api/admin/clients`, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          name: input.name.trim(),
          business_name: input.business_name.trim(),
          joining_date: input.joining_date,
          location: input.location.trim(),
          monthly_reels_commitment: Number(input.monthly_reels_commitment),
          monthly_posts_commitment: Number(input.monthly_posts_commitment),
          email: input.email.trim().toLowerCase(),
          password: input.password,
          contact_number: input.contact_number.trim(),
          logo_url: logoUrl,
        }),
      });

      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        isDefinitiveBackendFailure = true;
        // Clean up the uploaded logo because backend rejected account creation
        await this.deleteClientLogo(logoUrl).catch(() => {});
        throw new Error(
          payload?.detail ||
            "Unable to create the client account. Please try again."
        );
      }

      if (!payload?.client || !payload?.login) {
        throw new Error(
          "The server returned an unexpected client creation response."
        );
      }

      return {
        client: payload.client as Client,
        login: payload.login,
      };
    } catch (err) {
      if (!isDefinitiveBackendFailure) {
        // For ambiguous network failures, verify database state before cleaning up
        try {
          const { data } = await supabase
            .from("clients")
            .select("id, logo_url")
            .eq("logo_url", logoUrl)
            .limit(1);

          if (!data || data.length === 0) {
            // Client record does not exist in DB: safe to clean up
            await this.deleteClientLogo(logoUrl).catch(() => {});
          }
        } catch {
          // If verification query fails, retain file to prevent broken references
          console.warn(
            "Ambiguous creation outcome; retaining logo file to prevent broken references."
          );
        }
      }

      throw err;
    }
  },

  async updateClient(
    clientId: string,
    input: UpdateClientInput
  ): Promise<Client> {
    const accessToken = await getAccessToken();

    const response = await fetch(
      `${API_BASE_URL}/api/admin/clients/${encodeURIComponent(clientId)}`,
      {
        method: "PATCH",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify(input),
      }
    );

    const payload = await response.json().catch(() => null);

    if (!response.ok) {
      throw new Error(
        payload?.detail || "Unable to update client details. Please try again."
      );
    }

    return payload as Client;
  },

  async getClientWorkspaceOverview(
    clientId: string
  ): Promise<ClientWorkspaceOverview> {
    const accessToken = await getAccessToken();

    const response = await fetch(
      `${API_BASE_URL}/api/admin/clients/${encodeURIComponent(clientId)}/overview`,
      {
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );

    const payload = await response.json().catch(() => null);

    if (!response.ok) {
      throw new Error(
        payload?.detail || "Unable to load client workspace data."
      );
    }

    return payload as ClientWorkspaceOverview;
  },

  async getAdminDashboardStats(): Promise<AdminDashboardStats> {
    const accessToken = await getAccessToken();

    const response = await fetch(
      `${API_BASE_URL}/api/admin/clients/dashboard/stats`,
      {
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );

    const payload = await response.json().catch(() => null);

    if (!response.ok) {
      throw new Error(
        payload?.detail || "Unable to load operational dashboard statistics."
      );
    }

    return payload as AdminDashboardStats;
  },

  async uploadClientLogo(file: File): Promise<string> {
    const allowedTypes = [
      "image/png",
      "image/jpeg",
      "image/webp",
    ];

    if (!allowedTypes.includes(file.type)) {
      throw new Error(
        "Only PNG, JPG, JPEG and WebP images are allowed."
      );
    }

    if (file.size > 2 * 1024 * 1024) {
      throw new Error("Logo file size must not exceed 2 MB.");
    }

    const extension = file.name.split(".").pop()?.toLowerCase();

    if (
      !extension ||
      !["png", "jpg", "jpeg", "webp"].includes(extension)
    ) {
      throw new Error("Invalid logo file extension.");
    }

    const filePath = `${crypto.randomUUID()}.${extension}`;

    const { error } = await supabase.storage
      .from(CLIENT_LOGO_BUCKET)
      .upload(filePath, file, {
        cacheControl: "3600",
        upsert: false,
        contentType: file.type,
      });

    if (error) throw error;

    const { data } = supabase.storage
      .from(CLIENT_LOGO_BUCKET)
      .getPublicUrl(filePath);

    return data.publicUrl;
  },

  async setClientStatus(
    clientId: string,
    status: "active" | "inactive"
  ): Promise<Client> {
    return this.updateClient(clientId, { status });
  },
};