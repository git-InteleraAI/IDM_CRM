import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import {
  clientService,
  type Client,
} from "../services/client.service";

import AddClientModal from "../components/AddClientModal";
import EditClientModal from "../components/EditClientModal";

export default function ClientListPage() {
  const navigate = useNavigate();
  const [clients, setClients] = useState<Client[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [updatingClientId, setUpdatingClientId] = useState<string | null>(null);

  // Fetch all clients
  const fetchClients = async () => {
    try {
      setLoading(true);
      setError(null);

      const data = await clientService.getAllClients();
      setClients(data);
    } catch (err) {
      console.error("Failed to fetch clients:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to load clients."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void fetchClients();
    }, 0);

    return () => window.clearTimeout(timeoutId);
  }, []);

  // Search clients matching either client name or business name
  const filteredClients = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return clients;

    return clients.filter((client) => {
      const nameMatches = client.name?.toLowerCase().includes(term);
      const businessMatches = client.business_name?.toLowerCase().includes(term);
      return Boolean(nameMatches || businessMatches);
    });
  }, [clients, searchTerm]);

  // Dashboard statistics
  const activeCount = clients.filter(
    (client) => client.status === "active"
  ).length;

  const inactiveCount = clients.filter(
    (client) => client.status === "inactive"
  ).length;

  // Format created date
  const formatDate = (date: string) => {
    return new Date(date).toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  };

  // Handle newly created client
  const handleClientCreated = (client: Client) => {
    setClients((previousClients) => [
      client,
      ...previousClients,
    ]);
  };

  // Handle updated client
  const handleClientUpdated = (updatedClient: Client) => {
    setClients((previousClients) =>
      previousClients.map((client) =>
        client.id === updatedClient.id ? updatedClient : client
      )
    );

    setEditingClient(null);
  };

  // Activate or deactivate client
  const handleToggleStatus = async (client: Client) => {
    if (updatingClientId) return;

    const newStatus =
      client.status === "active" ? "inactive" : "active";

    const confirmed = window.confirm(
      `Are you sure you want to ${
        newStatus === "inactive" ? "deactivate" : "activate"
      } ${client.name}?`
    );

    if (!confirmed) return;

    try {
      setUpdatingClientId(client.id);
      const updatedClient = await clientService.setClientStatus(
        client.id,
        newStatus
      );

      setClients((previousClients) =>
        previousClients.map((item) =>
          item.id === updatedClient.id ? updatedClient : item
        )
      );
    } catch (err) {
      console.error("Failed to update client status:", err);

      window.alert(
        err instanceof Error
          ? err.message
          : "Unable to update client status."
      );
    } finally {
      setUpdatingClientId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#292929]">
            Client Management
          </h1>

          <p className="mt-1 text-sm text-[#77716A]">
            Create, manage and monitor your digital marketing clients across all studio pipelines.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="inline-flex items-center justify-center rounded-lg bg-[#B5090B] px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-[#960709] cursor-pointer"
        >
          + Add New Client
        </button>
      </div>

      {/* Statistics */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="rounded-xl border border-[#E7E2DA] bg-[#FFFFFF] p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#77716A]">Total Clients</p>
          <h2 className="mt-1 text-2xl font-semibold text-[#292929] tabular-nums">
            {clients.length}
          </h2>
          <p className="mt-1 text-xs text-[#77716A]">Managed brand accounts</p>
        </div>

        <div className="rounded-xl border border-[#E7E2DA] bg-[#FFFFFF] p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#16845B]">Active Clients</p>
          <h2 className="mt-1 text-2xl font-semibold text-[#16845B] tabular-nums">
            {activeCount}
          </h2>
          <p className="mt-1 text-xs text-[#16845B]">Operating normally</p>
        </div>

        <div className="rounded-xl border border-[#E7E2DA] bg-[#FFFFFF] p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#77716A]">Inactive Clients</p>
          <h2 className="mt-1 text-2xl font-semibold text-[#77716A] tabular-nums">
            {inactiveCount}
          </h2>
          <p className="mt-1 text-xs text-[#77716A]">Access paused</p>
        </div>
      </div>

      {/* Client Table */}
      <div className="overflow-hidden rounded-xl border border-[#E7E2DA] bg-[#FFFFFF]">
        {/* Table Header and Search */}
        <div className="flex flex-col gap-4 border-b border-[#E7E2DA] p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#292929]">
              All Clients
            </h2>

            <p className="mt-0.5 text-xs text-[#77716A]">
              Manage registered client accounts, portals, and service commitments.
            </p>
          </div>

          <input
            type="search"
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            placeholder="Search by client or business name..."
            className="w-full rounded-lg border border-[#E7E2DA] bg-[#F3EFE8] px-3.5 py-2 text-sm text-[#292929] placeholder:text-[#77716A] focus:bg-[#FFFFFF] focus:border-[#B5090B] focus:ring-1 focus:ring-[#B5090B] outline-none sm:max-w-xs transition"
          />
        </div>

        {/* Table Content */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#F3EFE8] text-xs font-semibold uppercase tracking-wider text-[#77716A] border-b border-[#E7E2DA]">
              <tr>
                <th className="px-5 py-3 font-semibold">Client</th>
                <th className="px-5 py-3 font-semibold">Status</th>
                <th className="px-5 py-3 font-semibold">Timeline</th>
                <th className="px-5 py-3 text-right font-semibold">
                  Actions
                </th>
              </tr>
            </thead>

            <tbody>
              {loading ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-5 py-12 text-center text-sm text-[#77716A]"
                  >
                    Loading clients...
                  </td>
                </tr>
              ) : error ? (
                <tr>
                  <td colSpan={4} className="px-5 py-12 text-center">
                    <p className="font-semibold text-[#B5090B]">
                      Failed to load clients
                    </p>

                    <p className="mt-1 text-xs text-[#77716A]">
                      {error}
                    </p>

                    <button
                      type="button"
                      onClick={() => void fetchClients()}
                      className="mt-3 text-xs font-semibold text-[#B5090B] hover:underline cursor-pointer"
                    >
                      Try again
                    </button>
                  </td>
                </tr>
              ) : filteredClients.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-5 py-12 text-center">
                    <h3 className="font-semibold text-[#292929]">
                      No clients found
                    </h3>

                    <p className="mt-1 text-xs text-[#77716A]">
                      {searchTerm
                        ? "No clients match your search query."
                        : "Create your first client account to get started."}
                    </p>
                  </td>
                </tr>
              ) : (
                filteredClients.map((client) => (
                  <tr
                    key={client.id}
                    className="border-t border-[#E7E2DA] hover:bg-[#F3EFE8]/50 transition"
                  >
                    {/* Client Name and Logo */}
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        {client.logo_url ? (
                          <img
                            src={client.logo_url}
                            alt={`${client.name} logo`}
                            className="h-10 w-10 rounded-lg border border-[#E7E2DA] object-contain cursor-pointer shrink-0 bg-white"
                            onClick={() => navigate(`/admin/clients/${client.id}`)}
                          />
                        ) : (
                          <div
                            onClick={() => navigate(`/admin/clients/${client.id}`)}
                            className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg bg-[#FBF2F2] font-semibold text-xs text-[#B5090B] hover:bg-[#B5090B] hover:text-white transition shrink-0"
                          >
                            {client.name.charAt(0).toUpperCase()}
                          </div>
                        )}

                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => navigate(`/admin/clients/${client.id}`)}
                            className="font-semibold text-sm text-[#292929] hover:text-[#B5090B] text-left block truncate transition cursor-pointer"
                          >
                            {client.name}
                          </button>
                          {client.business_name && (
                            <span className="text-xs text-[#77716A] block truncate mt-0.5">
                              {client.business_name}
                            </span>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Client Status */}
                    <td className="px-5 py-3.5">
                      <span
                        className={`inline-block rounded-md px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wider ${
                          client.status === "active"
                            ? "bg-[#16845B]/10 text-[#16845B]"
                            : "bg-[#77716A]/10 text-[#77716A]"
                        }`}
                      >
                        {client.status}
                      </span>
                    </td>

                    {/* Timeline / Dates */}
                    <td className="px-5 py-3.5 text-[#77716A]">
                      <div className="text-xs">
                        {client.joining_date && (
                          <div className="text-[#292929] font-medium">
                            Joined: {formatDate(client.joining_date)}
                          </div>
                        )}
                        <div className="text-[#77716A] text-xs mt-0.5">
                          Created: {formatDate(client.created_at)}
                        </div>
                      </div>
                    </td>

                    {/* Actions */}
                    <td className="px-5 py-3.5 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => navigate(`/admin/clients/${client.id}`)}
                          className="rounded-lg bg-[#FBF2F2] px-3 py-1.5 text-xs font-semibold text-[#B5090B] transition hover:bg-[#B5090B] hover:text-white cursor-pointer"
                        >
                          Workspace
                        </button>

                        <button
                          type="button"
                          onClick={() => setEditingClient(client)}
                          className="rounded-lg border border-[#E7E2DA] bg-white px-2.5 py-1.5 text-xs font-medium text-[#292929] transition hover:bg-[#F3EFE8] cursor-pointer"
                        >
                          Edit
                        </button>

                        <button
                          type="button"
                          disabled={updatingClientId === client.id}
                          onClick={() => void handleToggleStatus(client)}
                          className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                            updatingClientId === client.id
                              ? "opacity-50 cursor-not-allowed text-[#77716A]"
                              : client.status === "active"
                              ? "text-[#B5090B] hover:bg-[#FBF2F2]"
                              : "text-[#16845B] hover:bg-[#16845B]/10"
                          }`}
                        >
                          {updatingClientId === client.id
                            ? "Updating..."
                            : client.status === "active"
                            ? "Deactivate"
                            : "Activate"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Client Modal */}
      {showAddModal && (
        <AddClientModal
          onClose={() => setShowAddModal(false)}
          onClientCreated={handleClientCreated}
        />
      )}

      {/* Edit Client Modal */}
      {editingClient && (
        <EditClientModal
          client={editingClient}
          onClose={() => setEditingClient(null)}
          onClientUpdated={handleClientUpdated}
        />
      )}
    </div>
  );
}
