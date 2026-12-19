
import { useCallback, useEffect, useState } from "react";
import {
  Search,
  Users,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  UserCheck,
  UserX,
} from "lucide-react";

import { api, errorMessage } from "../lib/api";
import { Spinner, ErrorNote, Empty } from "../components/ui";

interface Student {
  id: string;
  email: string;
  full_name: string | null;
  is_active: boolean;
  roles: string[];
  created_at: string;
}

interface StudentsResponse {
  items: Student[];
  total: number;
  page: number;
  page_size: number;
}

const PAGE_SIZE = 20;

export default function AdminStudents() {
  const [students, setStudents] = useState<Student[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadStudents = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError("");

    try {
      const response = await api.get<StudentsResponse>(
        "/admin/students",
        {
          params: {
            page,
            page_size: PAGE_SIZE,
            q: search.trim() || undefined,
          },
          signal,
        }
      );

      setStudents(response.data.items);
      setTotal(response.data.total);
    } catch (err) {
      if (!signal?.aborted) {
        setError(errorMessage(err));
      }
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, [page, search]);

  useEffect(() => {
    const controller = new AbortController();

    void loadStudents(controller.signal);

    return () => controller.abort();
  }, [loadStudents]);

  async function changeStudentStatus(student: Student) {
    const action = student.is_active ? "deactivate" : "activate";

    const confirmed = window.confirm(
      `Are you sure you want to ${action} ${student.full_name || student.email}?`
    );

    if (!confirmed) return;

    setBusyId(student.id);
    setError("");

    try {
      const endpoint = student.is_active
        ? `/admin/students/${encodeURIComponent(student.id)}/suspend`
        : `/admin/students/${encodeURIComponent(student.id)}/reactivate`;

      await api.post(endpoint);

      await loadStudents();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const activeCount = students.filter(
    (student) => student.is_active
  ).length;

  const inactiveCount = students.length - activeCount;

  return (
    <div className="space-y-7">
      {/* Page heading */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-primary">
            Administration
          </p>

          <h1 className="mt-2 font-display text-3xl">
            Students
          </h1>

          <p className="mt-2 text-sm text-ink-muted">
            Manage registered students and their account access.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadStudents()}
          disabled={loading}
          className="btn-outline inline-flex items-center justify-center gap-2"
        >
          <RefreshCw size={16} />
          Refresh
        </button>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-lg border border-line bg-surface p-5">
          <div className="flex items-center justify-between">
            <p className="text-sm text-ink-muted">
              Total students
            </p>
            <Users size={19} className="text-primary" />
          </div>

          <p className="mt-3 text-3xl font-semibold">
            {total}
          </p>
        </div>

        <div className="rounded-lg border border-line bg-surface p-5">
          <div className="flex items-center justify-between">
            <p className="text-sm text-ink-muted">
              Active on this page
            </p>
            <UserCheck size={19} className="text-green-600" />
          </div>

          <p className="mt-3 text-3xl font-semibold">
            {activeCount}
          </p>
        </div>

        <div className="rounded-lg border border-line bg-surface p-5">
          <div className="flex items-center justify-between">
            <p className="text-sm text-ink-muted">
              Inactive on this page
            </p>
            <UserX size={19} className="text-danger" />
          </div>

          <p className="mt-3 text-3xl font-semibold">
            {inactiveCount}
          </p>
        </div>
      </div>

      {/* Search */}
      <div className="rounded-lg border border-line bg-surface p-4">
        <div className="relative">
          <Search
            size={18}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
          />

          <input
            type="search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Search by student name or email..."
            className="input w-full pl-10"
          />
        </div>
      </div>

      {/* Error */}
      {error && <ErrorNote message={error} />}

      {/* Student table */}
      <div className="overflow-hidden rounded-lg border border-line bg-surface">
        <div className="border-b border-line px-5 py-4">
          <h2 className="font-semibold">
            Registered students
          </h2>

          <p className="mt-1 text-sm text-ink-muted">
            {total} student accounts found
          </p>
        </div>

        {loading ? (
          <Spinner />
        ) : students.length === 0 ? (
          <div className="p-5">
            <Empty
              title="No students found"
              hint="Registered student accounts will appear here."
            />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-left text-sm">
                <thead className="bg-bg text-xs uppercase tracking-wide text-ink-muted">
                  <tr>
                    <th className="px-5 py-4">Student</th>
                    <th className="px-5 py-4">Email</th>
                    <th className="px-5 py-4">Joined</th>
                    <th className="px-5 py-4">Status</th>
                    <th className="px-5 py-4 text-right">
                      Account action
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-line">
                  {students.map((student) => (
                    <tr key={student.id} className="hover:bg-bg/60">
                      <td className="px-5 py-4 font-medium">
                        {student.full_name?.trim() || "Unnamed student"}
                      </td>

                      <td className="px-5 py-4 text-ink-muted">
                        {student.email}
                      </td>

                      <td className="px-5 py-4 text-ink-muted">
                        {student.created_at
                          ? new Date(student.created_at).toLocaleDateString()
                          : "—"}
                      </td>

                      <td className="px-5 py-4">
                        <span
                          className={[
                            "inline-flex rounded-full px-3 py-1 text-xs font-medium",
                            student.is_active
                              ? "bg-green-100 text-green-700"
                              : "bg-red-100 text-red-700",
                          ].join(" ")}
                        >
                          {student.is_active ? "Active" : "Inactive"}
                        </span>
                      </td>

                      <td className="px-5 py-4 text-right">
                        <button
                          type="button"
                          onClick={() => void changeStudentStatus(student)}
                          disabled={busyId === student.id}
                          className={[
                            "rounded-md border px-3 py-2 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50",
                            student.is_active
                              ? "border-red-200 text-red-700 hover:bg-red-50"
                              : "border-green-200 text-green-700 hover:bg-green-50",
                          ].join(" ")}
                        >
                          {busyId === student.id
                            ? "Updating..."
                            : student.is_active
                              ? "Deactivate"
                              : "Activate"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            <div className="flex flex-col justify-between gap-3 border-t border-line px-5 py-4 sm:flex-row sm:items-center">
              <p className="text-sm text-ink-muted">
                Page {page} of {totalPages}
              </p>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                  disabled={page <= 1 || loading}
                  className="btn-outline inline-flex items-center gap-1 disabled:opacity-40"
                >
                  <ChevronLeft size={16} />
                  Previous
                </button>

                <button
                  type="button"
                  onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
                  disabled={page >= totalPages || loading}
                  className="btn-outline inline-flex items-center gap-1 disabled:opacity-40"
                >
                  Next
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
