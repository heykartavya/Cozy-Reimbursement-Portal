import React, { useState, useEffect } from "react";
import { formatDate } from "../lib/utils";
import { ExternalLink, Download, Search, Filter, Loader2, Trash2, X, Calendar, FileText, Pencil } from "lucide-react";
import * as XLSX from "xlsx";

interface Claim {
  id: string;
  submitterName: string;
  category: string;
  amount: number;
  reason: string;
  receiptUrl: string;
  receiptUrls?: string[];
  submissionDate: string;
  status: "Pending" | "Approved" | "Paid";
  paymentDate?: string;
  paymentNotes?: string;
}

const getTodayDateString = () => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

export default function NeilApprovalDesk() {
  const [claims, setClaims] = useState<Claim[]>([]);
  const [loading, setLoading] = useState(true);
  const [dateRange, setDateRange] = useState({ start: "", end: "" });
  const [searchTerm, setSearchTerm] = useState("");
  
  const [selectedUser, setSelectedUser] = useState('All');
  const [selectedStatus, setSelectedStatus] = useState('All');
  const [selectedClaimIds, setSelectedClaimIds] = useState<string[]>([]);
  const [isUpdating, setIsUpdating] = useState(false);

  const [paymentModalIds, setPaymentModalIds] = useState<string[]>([]);
  const [paymentDate, setPaymentDate] = useState(getTodayDateString());
  const [paymentNotes, setPaymentNotes] = useState("");
  const [savingPayment, setSavingPayment] = useState(false);
  const [paymentError, setPaymentError] = useState("");

  const uniqueSubmitters = Array.from(new Set(claims.map(c => c.submitterName))).filter(Boolean).sort();

  useEffect(() => {
    fetchClaims();
  }, []);

  useEffect(() => {
    if (paymentModalIds.length === 0) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !savingPayment) {
        closePaymentModal();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [paymentModalIds, savingPayment]);

  const fetchClaims = async () => {
    try {
      const res = await fetch("/api/claims");
      const data = await res.json();
      setClaims(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error(error);
      setClaims([]);
    } finally {
      setLoading(false);
    }
  };

  const openPaymentModal = (ids: string[]) => {
    if (ids.length === 0) return;
    const singleClaim = ids.length === 1 ? claims.find(c => c.id === ids[0]) : undefined;
    setPaymentModalIds(ids);
    setPaymentDate(singleClaim?.paymentDate || getTodayDateString());
    setPaymentNotes(singleClaim?.paymentNotes || "");
    setPaymentError("");
  };

  const closePaymentModal = () => {
    if (savingPayment) return;
    setPaymentModalIds([]);
    setPaymentError("");
  };

  const handleStatusChange = (claim: Claim, nextStatus: string) => {
    if (nextStatus === "Paid") {
      openPaymentModal([claim.id]);
      return;
    }
    updateStatus(claim.id, nextStatus);
  };

  const updateStatus = async (
    id: string,
    status: string,
    paymentDetails?: { paymentDate: string; paymentNotes: string }
  ) => {
    try {
      const payload =
        status === "Paid" && paymentDetails
          ? { status, paymentDate: paymentDetails.paymentDate, paymentNotes: paymentDetails.paymentNotes }
          : { status, paymentDate: "", paymentNotes: "" };

      const res = await fetch(`/api/claims/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        setClaims(prev =>
          prev.map(c =>
            c.id === id
              ? {
                  ...c,
                  status: status as Claim["status"],
                  paymentDate: payload.paymentDate,
                  paymentNotes: payload.paymentNotes,
                }
              : c
          )
        );
        return true;
      }
      return false;
    } catch (error) {
      console.error(error);
      return false;
    }
  };

  const handleConfirmPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (paymentModalIds.length === 0) return;
    if (!paymentDate) {
      setPaymentError("Please select the payment date.");
      return;
    }

    setSavingPayment(true);
    setPaymentError("");

    try {
      const trimmedNotes = paymentNotes.trim();
      const responses = await Promise.all(
        paymentModalIds.map(id =>
          fetch(`/api/claims/${id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              status: "Paid",
              paymentDate,
              paymentNotes: trimmedNotes,
            }),
          })
        )
      );

      if (responses.some(res => !res.ok)) {
        throw new Error("One or more claims could not be updated.");
      }

      const updatedSet = new Set(paymentModalIds);
      setClaims(prev =>
        prev.map(c =>
          updatedSet.has(c.id)
            ? { ...c, status: "Paid", paymentDate, paymentNotes: trimmedNotes }
            : c
        )
      );

      if (paymentModalIds.length > 1 || selectedClaimIds.some(id => updatedSet.has(id))) {
        setSelectedClaimIds(prev => prev.filter(id => !updatedSet.has(id)));
      }
      setPaymentModalIds([]);
    } catch (error: any) {
      console.error("Failed to save payment details:", error);
      setPaymentError(error.message || "Failed to save payment details. Please try again.");
    } finally {
      setSavingPayment(false);
    }
  };

  const exportToExcel = () => {
    const filtered = (claims || []).filter(c => {
      const date = new Date(c.submissionDate);
      const start = dateRange.start ? new Date(dateRange.start) : null;
      const end = dateRange.end ? new Date(dateRange.end) : null;
      return (!start || date >= start) && (!end || date <= end);
    });

    const rows = filtered.map(c => ({
      Submitter: c.submitterName,
      Category: c.category,
      Reason: c.reason,
      Amount: c.amount,
      Status: c.status,
      "Submission Date": formatDate(c.submissionDate),
      "Payment Date": c.status === "Paid" && c.paymentDate ? formatDate(c.paymentDate) : "",
      "Payment Notes / Ref No": c.status === "Paid" ? c.paymentNotes || "" : "",
      Receipts: c.receiptUrls && c.receiptUrls.length > 0 ? c.receiptUrls.join(", ") : c.receiptUrl || "",
    }));

    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Claims");
    XLSX.writeFile(workbook, `CozyFarms_Claims_${getTodayDateString()}.xlsx`);
  };

  const filteredClaims = (claims || []).filter(c => {
    const term = searchTerm.toLowerCase();
    const matchSearch = c.submitterName.toLowerCase().includes(term) ||
                        c.category.toLowerCase().includes(term) ||
                        c.reason.toLowerCase().includes(term) ||
                        (c.paymentNotes || "").toLowerCase().includes(term);
    const matchUser = selectedUser === 'All' || c.submitterName === selectedUser;
    const matchStatus = selectedStatus === 'All' || c.status === selectedStatus;
    
    return matchSearch && matchUser && matchStatus;
  });

  const totalSelectedAmount = claims
    .filter(claim => selectedClaimIds.includes(claim.id))
    .reduce((sum, claim) => sum + Number(claim.amount), 0);

  const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.checked) {
      setSelectedClaimIds(filteredClaims.map(c => c.id));
    } else {
      setSelectedClaimIds([]);
    }
  };

  const handleSelectClaim = (id: string) => {
    setSelectedClaimIds(prev => 
      prev.includes(id) ? prev.filter(claimId => claimId !== id) : [...prev, id]
    );
  };

  const handleBatchStatusUpdate = async (newStatus: string) => {
    if (selectedClaimIds.length === 0) return;
    if (newStatus === 'Paid') {
      openPaymentModal(selectedClaimIds);
      return;
    }
    setIsUpdating(true);

    try {
      await Promise.all(
        selectedClaimIds.map(id => 
          fetch(`/api/claims/${id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: newStatus, paymentDate: '', paymentNotes: '' })
          })
        )
      );
      setSelectedClaimIds([]);
      fetchClaims(); 
    } catch (error) {
      console.error("Batch update failed:", error);
    } finally {
      setIsUpdating(false);
    }
  };

  const handleDeleteSelected = async () => {
    if (selectedClaimIds.length === 0) return;
    
    const confirmDelete = window.confirm(`Are you sure you want to permanently delete ${selectedClaimIds.length} claim(s)? This will also remove them from the Google Sheet.`);
    if (!confirmDelete) return;

    setIsUpdating(true);

    try {
      await Promise.all(
        selectedClaimIds.map(id => 
          fetch(`/api/claims/${id}`, {
            method: 'DELETE'
          })
        )
      );
      setSelectedClaimIds([]);
      fetchClaims(); 
    } catch (error) {
      console.error("Batch delete failed:", error);
    } finally {
      setIsUpdating(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto py-12 px-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between mb-8 gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Approval Desk</h1>
          <p className="text-slate-600">Manage and process reimbursement requests.</p>
        </div>
        
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-lg px-3 py-1.5">
            <Filter className="w-4 h-4 text-slate-400" />
            <input 
              type="date" 
              className="text-sm outline-none" 
              value={dateRange.start}
              onChange={(e) => setDateRange({ ...dateRange, start: e.target.value })}
            />
            <span className="text-slate-300">to</span>
            <input 
              type="date" 
              className="text-sm outline-none" 
              value={dateRange.end}
              onChange={(e) => setDateRange({ ...dateRange, end: e.target.value })}
            />
          </div>
          <button 
            onClick={exportToExcel}
            className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-colors text-sm font-medium"
          >
            <Download className="w-4 h-4" /> Export Excel
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden mb-6 p-4">
        <div className="flex flex-wrap gap-4 justify-between items-center mb-4">
          <div className="flex gap-4">
            <select 
              value={selectedUser} 
              onChange={(e) => { setSelectedUser(e.target.value); setSelectedClaimIds([]); }}
              className="p-2 border border-slate-200 rounded bg-white min-w-[150px] text-sm outline-none"
            >
              <option value="All">All Members</option>
              {uniqueSubmitters.map(name => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>

            <select 
              value={selectedStatus} 
              onChange={(e) => { setSelectedStatus(e.target.value); setSelectedClaimIds([]); }}
              className="p-2 border border-slate-200 rounded bg-white min-w-[150px] text-sm outline-none"
            >
              <option value="All">All Statuses</option>
              <option value="Pending">Pending</option>
              <option value="Approved">Approved</option>
              <option value="Paid">Paid</option>
            </select>
          </div>

          <div className="text-right">
            <div className="text-sm text-slate-500">{selectedClaimIds.length} claims selected</div>
            <div className="font-bold text-xl text-slate-800">Total: ₹{totalSelectedAmount.toLocaleString()}</div>
          </div>
        </div>

        <div className="flex flex-wrap gap-3 border-t border-slate-100 pt-4">
          <button 
            onClick={() => handleBatchStatusUpdate('Pending')}
            disabled={selectedClaimIds.length === 0 || isUpdating}
            className="bg-amber-500 hover:bg-amber-600 text-white px-4 py-2 rounded disabled:opacity-50 transition-colors text-sm font-medium"
          >
            Mark Pending
          </button>
          <button 
            onClick={() => handleBatchStatusUpdate('Approved')}
            disabled={selectedClaimIds.length === 0 || isUpdating}
            className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded disabled:opacity-50 transition-colors text-sm font-medium"
          >
            Approve Selected
          </button>
          <button 
            onClick={() => handleBatchStatusUpdate('Paid')}
            disabled={selectedClaimIds.length === 0 || isUpdating}
            className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded disabled:opacity-50 transition-colors text-sm font-medium"
          >
            Pay Selected
          </button>
          <button 
            onClick={handleDeleteSelected}
            disabled={selectedClaimIds.length === 0 || isUpdating}
            className="bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded disabled:opacity-50 transition-colors text-sm font-medium ml-auto flex items-center gap-2"
          >
            <Trash2 className="w-4 h-4" /> Delete Selected
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 bg-slate-50/50 flex items-center gap-3">
          <Search className="w-5 h-5 text-slate-400" />
          <input 
            type="text" 
            placeholder="Search by name, category, reason, or payment ref..."
            className="bg-transparent outline-none w-full text-sm"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                <th className="px-6 py-4 w-12">
                  <input 
                    type="checkbox" 
                    className="w-4 h-4 cursor-pointer rounded border-slate-300"
                    onChange={handleSelectAll}
                    checked={filteredClaims.length > 0 && selectedClaimIds.length === filteredClaims.length}
                  />
                </th>
                <th className="px-6 py-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">Submitter</th>
                <th className="px-6 py-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">Details</th>
                <th className="px-6 py-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">Amount</th>
                <th className="px-6 py-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">Status & Payment</th>
                <th className="px-6 py-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">Submitted</th>
                <th className="px-6 py-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center">
                    <Loader2 className="w-8 h-8 animate-spin mx-auto text-slate-400" />
                  </td>
                </tr>
              ) : filteredClaims.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-slate-500">No requests found.</td>
                </tr>
              ) : filteredClaims.map((claim) => (
                <tr key={claim.id} className="hover:bg-slate-50/50 transition-colors">
                  <td className="px-6 py-4">
                    <input 
                      type="checkbox" 
                      className="w-4 h-4 cursor-pointer rounded border-slate-300"
                      checked={selectedClaimIds.includes(claim.id)}
                      onChange={() => handleSelectClaim(claim.id)}
                    />
                  </td>
                  <td className="px-6 py-4">
                    <div className="font-medium text-slate-900">{claim.submitterName}</div>
                    <div className="text-xs text-slate-500">{claim.category}</div>
                  </td>
                  <td className="px-6 py-4">
                    <div className="text-sm text-slate-600 line-clamp-1 max-w-xs">{claim.reason}</div>
                    <div className="flex flex-wrap gap-2 mt-1">
                      {claim.receiptUrls && claim.receiptUrls.length > 0 ? (
                        claim.receiptUrls.map((url, i) => (
                          <a 
                            key={i}
                            href={url} 
                            target="_blank" 
                            rel="noreferrer"
                            className="text-indigo-600 text-xs hover:underline flex items-center gap-1"
                          >
                            <ExternalLink className="w-3 h-3" /> Proof {i + 1}
                          </a>
                        ))
                      ) : claim.receiptUrl ? (
                        <a 
                          href={claim.receiptUrl} 
                          target="_blank" 
                          rel="noreferrer"
                          className="text-indigo-600 text-xs hover:underline flex items-center gap-1"
                        >
                          <ExternalLink className="w-3 h-3" /> View Receipt
                        </a>
                      ) : (
                        <span className="text-slate-400 text-xs italic">No proof</span>
                      )}
                    </div>
                  </td>
                  <td className="px-6 py-4 font-semibold text-slate-900">₹{claim.amount}</td>
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-2">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium
                        ${claim.status === 'Paid' ? 'bg-emerald-100 text-emerald-800' : 
                          claim.status === 'Approved' ? 'bg-blue-100 text-blue-800' : 
                          'bg-amber-100 text-amber-800'}`}>
                        {claim.status}
                      </span>
                      {claim.status === 'Paid' && (
                        <button
                          type="button"
                          onClick={() => openPaymentModal([claim.id])}
                          className="text-slate-400 hover:text-slate-700 transition-colors p-0.5"
                          title="Edit payment details"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    {claim.status === 'Paid' && (claim.paymentDate || claim.paymentNotes) && (
                      <div className="mt-1.5 space-y-0.5 max-w-[200px]">
                        {claim.paymentDate && (
                          <div className="text-xs text-slate-600 flex items-center gap-1">
                            <Calendar className="w-3 h-3 text-slate-400 shrink-0" />
                            <span>Paid {formatDate(claim.paymentDate)}</span>
                          </div>
                        )}
                        {claim.paymentNotes && (
                          <div className="text-xs text-slate-500 flex items-start gap-1 break-words">
                            <FileText className="w-3 h-3 text-slate-400 shrink-0 mt-0.5" />
                            <span className="line-clamp-2" title={claim.paymentNotes}>
                              {claim.paymentNotes}
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                  </td>
                  <td className="px-6 py-4 text-sm text-slate-500">{formatDate(claim.submissionDate)}</td>
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-2">
                      <select 
                        value={claim.status}
                        onChange={(e) => handleStatusChange(claim, e.target.value)}
                        className="text-xs border border-slate-200 rounded px-2 py-1 outline-none bg-white hover:border-slate-300 transition-colors"
                      >
                        <option value="Pending">Pending</option>
                        <option value="Approved">Approved</option>
                        <option value="Paid">Paid</option>
                      </select>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {paymentModalIds.length > 0 && (() => {
        const modalClaims = claims.filter(c => paymentModalIds.includes(c.id));
        const modalTotal = modalClaims.reduce((sum, c) => sum + Number(c.amount), 0);
        const isSingleEdit = modalClaims.length === 1 && modalClaims[0].status === 'Paid';
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
            onClick={closePaymentModal}
          >
            <div
              className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">
                    {isSingleEdit
                      ? "Edit Payment Details"
                      : modalClaims.length > 1
                        ? `Mark ${modalClaims.length} Claims as Paid`
                        : "Mark Claim as Paid"}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {modalClaims.length === 1
                      ? `${modalClaims[0].submitterName} · ${modalClaims[0].category} · ₹${Number(modalClaims[0].amount).toLocaleString()}`
                      : `${modalClaims.length} claims selected · Total: ₹${modalTotal.toLocaleString()}`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closePaymentModal}
                  disabled={savingPayment}
                  className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors disabled:opacity-50"
                  aria-label="Close modal"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleConfirmPayment} className="p-6 space-y-4">
                {paymentError && (
                  <div className="p-3 bg-red-50 border border-red-100 text-red-600 text-sm rounded-lg">
                    {paymentError}
                  </div>
                )}

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Payment Date <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={paymentDate}
                    onChange={(e) => setPaymentDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:ring-2 focus:ring-slate-900 focus:border-transparent outline-none transition-all"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Notes / Reference No.
                  </label>
                  <textarea
                    rows={3}
                    value={paymentNotes}
                    onChange={(e) => setPaymentNotes(e.target.value)}
                    placeholder="e.g. UTR / UPI Ref No., bank account, or payment note"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:ring-2 focus:ring-slate-900 focus:border-transparent outline-none transition-all resize-none"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={closePaymentModal}
                    disabled={savingPayment}
                    className="px-4 py-2 text-sm font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingPayment}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors disabled:opacity-50"
                  >
                    {savingPayment && <Loader2 className="w-4 h-4 animate-spin" />}
                    {isSingleEdit ? "Save Details" : "Confirm Payment"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      <div className="mt-8 text-center">
        <div className="inline-flex items-center gap-2 px-3 py-1 bg-slate-100 rounded-full text-[10px] font-medium text-slate-500 uppercase tracking-wider">
          <div className={`w-1.5 h-1.5 rounded-full ${claims.length > 0 ? 'bg-emerald-500' : 'bg-amber-500'}`}></div>
          Database Connection: {claims.length > 0 ? 'Active' : 'Checking...'}
        </div>
      </div>
    </div>
  );
}
