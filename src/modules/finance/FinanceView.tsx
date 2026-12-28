import React, { useMemo, useState } from 'react';
import { CreditCard, Download, Plus, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { FeeInvoice, FinanceTransaction, InvoiceStatus, Language, WorkspaceData } from '../../types/uems.ts';
import { downloadCsv, formatCurrency } from '../../utils/academicMath.ts';

interface FinanceViewProps {
  workspace: WorkspaceData;
  lang: Language;
  onCreateInvoice: (payload: {
    studentId: string;
    category: FeeInvoice['category'];
    amountDue: number;
    amountPaid: number;
    dueDate: string;
  }) => Promise<boolean>;
  onRecordPayment: (invoiceId: string, paymentAmount: number) => Promise<boolean>;
  onCreateTransaction: (payload: {
    transactionType: FinanceTransaction['transactionType'];
    category: string;
    description: string;
    amount: number;
    currency: 'ETB' | 'USD';
    transactionDate: string;
  }) => Promise<boolean>;
}

export const FinanceView: React.FC<FinanceViewProps> = ({
  workspace,
  onCreateInvoice,
  onRecordPayment,
  onCreateTransaction,
}) => {
  const { t } = useTranslation();
  const [financeTab, setFinanceTab] = useState<'invoices' | 'ledger'>('invoices');
  const [statusFilter, setStatusFilter] = useState<'ALL' | InvoiceStatus>('ALL');
  const [showNewInvoice, setShowNewInvoice] = useState(false);
  const [showNewTx, setShowNewTx] = useState(false);
  const [payingInvoiceId, setPayingInvoiceId] = useState<string | null>(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [saving, setSaving] = useState(false);

  // New invoice fields
  const [studentId, setStudentId] = useState(workspace.students[0]?.id || '');
  const [category, setCategory] = useState<FeeInvoice['category']>('Tuition');
  const [amountDue, setAmountDue] = useState(12500);
  const [dueDate, setDueDate] = useState(() => new Date().toISOString().slice(0, 10));

  // New income/expense transaction fields
  const [txType, setTxType] = useState<'income' | 'expense'>('income');
  const [txCategory, setTxCategory] = useState('Tuition Settlement');
  const [txDescription, setTxDescription] = useState('');
  const [txAmount, setTxAmount] = useState(25000);
  const [txDate, setTxDate] = useState(() => new Date().toISOString().slice(0, 10));

  const studentMap = useMemo(
    () => new Map(workspace.students.map((s) => [s.id, s])),
    [workspace.students],
  );

  const totalDue = workspace.invoices.reduce((sum, i) => sum + i.amountDue, 0);
  const totalCollected = workspace.invoices.reduce((sum, i) => sum + i.amountPaid, 0);
  const totalOutstanding = Math.max(0, totalDue - totalCollected);

  const totalIncome = workspace.financeTransactions
    .filter((t) => t.transactionType === 'income')
    .reduce((sum, t) => sum + t.amount, 0);
  const totalExpenses = workspace.financeTransactions
    .filter((t) => t.transactionType === 'expense')
    .reduce((sum, t) => sum + t.amount, 0);
  const netBalance = totalIncome - totalExpenses;

  const filteredInvoices = useMemo(
    () =>
      workspace.invoices.filter((inv) =>
        statusFilter === 'ALL' ? true : inv.status === statusFilter,
      ),
    [workspace.invoices, statusFilter],
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentId || amountDue <= 0) return;
    setSaving(true);
    const ok = await onCreateInvoice({
      studentId,
      category,
      amountDue,
      amountPaid: 0,
      dueDate,
    });
    setSaving(false);
    if (ok) {
      setShowNewInvoice(false);
    }
  };

  const handleCreateTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!txCategory.trim() || !txDescription.trim() || txAmount <= 0) return;
    setSaving(true);
    const ok = await onCreateTransaction({
      transactionType: txType,
      category: txCategory.trim(),
      description: txDescription.trim(),
      amount: txAmount,
      currency: 'ETB',
      transactionDate: txDate,
    });
    setSaving(false);
    if (ok) {
      setTxDescription('');
      setShowNewTx(false);
    }
  };

  const handlePaySubmit = async (e: React.FormEvent, invoice: FeeInvoice) => {
    e.preventDefault();
    const numeric = Number(paymentAmount);
    if (!Number.isFinite(numeric) || numeric <= 0) return;
    setSaving(true);
    const ok = await onRecordPayment(invoice.id, numeric);
    setSaving(false);
    if (ok) {
      setPayingInvoiceId(null);
      setPaymentAmount('');
    }
  };

  const handleExport = () => {
    if (financeTab === 'invoices') {
      downloadCsv(
        'uems-tuition-invoices.csv',
        ['Invoice', 'Student', 'Grade', 'Category', 'Term', 'Amount Due', 'Paid', 'Balance', 'Due Date', 'Status'],
        filteredInvoices.map((inv) => {
          const stu = studentMap.get(inv.studentId);
          return [
            inv.invoiceNumber,
            stu?.fullName || inv.studentId,
            stu ? `${stu.gradeLevel}-${stu.section}` : '',
            inv.category,
            inv.term,
            inv.amountDue,
            inv.amountPaid,
            Math.max(0, inv.amountDue - inv.amountPaid),
            inv.dueDate,
            inv.status,
          ];
        }),
      );
    } else {
      downloadCsv(
        'uems-income-expense-ledger.csv',
        ['Date', 'Type', 'Category', 'Description', 'Amount', 'Currency', 'Entered By'],
        workspace.financeTransactions.map((t) => [
          t.transactionDate,
          t.transactionType,
          t.category,
          t.description,
          t.amount,
          t.currency,
          t.enteredBy,
        ]),
      );
    }
  };

  return (
    <div className="space-y-6">
      {/* Financial KPI Summary */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{t('uems.collectedRevenue')}</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
            {formatCurrency(totalCollected)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {t('uems.tuitionBilled')}: {formatCurrency(totalDue)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{t('uems.outstandingBalance')}</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums dark:text-slate-100">
            {formatCurrency(totalOutstanding)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{workspace.currentTerm}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{t('uems.institutionalIncome')}</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums dark:text-slate-100">
            {formatCurrency(totalIncome)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {t('uems.expensesLabel')}: {formatCurrency(totalExpenses)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{t('uems.netOperatingBalance')}</p>
          <p
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              netBalance >= 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-red-700 dark:text-red-400'
            }`}
          >
            {formatCurrency(netBalance)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t('uems.payrollLedgerDesc')}</p>
        </div>
      </div>

      {/* Mode Switch + Actions */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-950">
            <button
              type="button"
              onClick={() => setFinanceTab('invoices')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                financeTab === 'invoices'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
              }`}
            >
              {t('uems.studentFeeInvoices')}
            </button>
            <button
              type="button"
              onClick={() => setFinanceTab('ledger')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                financeTab === 'ledger'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
              }`}
            >
              {t('uems.incomeExpenseLedger')}
            </button>
          </div>

          {financeTab === 'invoices' && (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | InvoiceStatus)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="ALL">{t('common.allStatuses')}</option>
              <option value="Paid">Paid</option>
              <option value="Partial">Partial</option>
              <option value="Pending">Pending</option>
              <option value="Overdue">Overdue</option>
            </select>
          )}
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{t('common.exportCsv')}</span>
          </button>

          {financeTab === 'invoices' ? (
            <button
              type="button"
              onClick={() => setShowNewInvoice((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 dark:bg-blue-600 whitespace-nowrap shrink-0"
            >
              {showNewInvoice ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              <span>{showNewInvoice ? t('common.cancel') : t('uems.newInvoice')}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowNewTx((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 dark:bg-blue-600 whitespace-nowrap shrink-0"
            >
              {showNewTx ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              <span>{showNewTx ? t('common.cancel') : t('uems.recordTransaction')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Create Invoice Form */}
      {financeTab === 'invoices' && showNewInvoice && (
        <form
          onSubmit={handleCreate}
          className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
        >
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{t('uems.newInvoice')}</h2>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">{t('uems.studentCol')}</label>
              <select
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {workspace.students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName} ({s.gradeLevel})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">{t('uems.category')}</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as FeeInvoice['category'])}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="Tuition">Tuition</option>
                <option value="Laboratory">Laboratory</option>
                <option value="Library & ICT">Library & ICT</option>
                <option value="Transport">Transport</option>
                <option value="Examination">Examination</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">{t('uems.amountEtb')}</label>
              <input
                type="number"
                min={1}
                required
                value={amountDue}
                onChange={(e) => setAmountDue(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">{t('uems.dueDate')}</label>
              <input
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={saving}
                className="w-full rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600"
              >
                {saving ? '...' : t('common.save')}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Create Income/Expense Transaction Form */}
      {financeTab === 'ledger' && showNewTx && (
        <form
          onSubmit={handleCreateTx}
          className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
        >
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{t('uems.recordIncomeExpense')}</h2>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-6">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">{t('uems.typeLabel')}</label>
              <select
                value={txType}
                onChange={(e) => setTxType(e.target.value as 'income' | 'expense')}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="income">{t('uems.income')}</option>
                <option value="expense">{t('uems.expense')}</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">{t('uems.category')}</label>
              <input
                type="text"
                required
                value={txCategory}
                onChange={(e) => setTxCategory(e.target.value)}
                placeholder="Payroll, Grant..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div className="lg:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">{t('uems.description')}</label>
              <input
                type="text"
                required
                value={txDescription}
                onChange={(e) => setTxDescription(e.target.value)}
                placeholder="..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">{t('uems.amountEtb')}</label>
              <input
                type="number"
                min={1}
                required
                value={txAmount}
                onChange={(e) => setTxAmount(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div className="flex items-end gap-2">
              <input
                type="date"
                required
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                aria-label="Transaction Date"
                className="w-32 rounded-lg border border-slate-300 bg-white px-2 py-2 font-mono text-xs text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={saving}
                className="flex-1 rounded-lg bg-blue-700 px-3 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600"
              >
                {t('common.save')}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Invoices Table OR Income/Expense Ledger Table */}
      {financeTab === 'invoices' ? (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t('uems.financeLedger')}</h2>
            <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
              {filteredInvoices.length} {t('uems.invoicesCount')}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400">
                  <th className="px-4 py-2.5">{t('uems.codeCol')}</th>
                  <th className="px-4 py-2.5">{t('uems.studentCol')}</th>
                  <th className="px-4 py-2.5">{t('uems.category')}</th>
                  <th className="px-4 py-2.5">{t('uems.dueDate')}</th>
                  <th className="px-4 py-2.5 text-right">{t('uems.amountDue')}</th>
                  <th className="px-4 py-2.5 text-right">{t('uems.paidLabel')}</th>
                  <th className="px-4 py-2.5 text-right">{t('uems.balanceCol')}</th>
                  <th className="px-4 py-2.5">{t('uems.statusCol')}</th>
                  <th className="px-4 py-2.5 text-right">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredInvoices.map((inv) => {
                  const stu = studentMap.get(inv.studentId);
                  const balance = Math.max(0, inv.amountDue - inv.amountPaid);
                  const tone =
                    inv.status === 'Paid'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : inv.status === 'Overdue'
                        ? 'text-red-700 dark:text-red-400'
                        : inv.status === 'Partial'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-slate-600 dark:text-slate-400';

                  return (
                    <React.Fragment key={inv.id}>
                      <tr className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-2.5 font-mono text-xs text-slate-600 tabular-nums dark:text-slate-300 whitespace-nowrap">
                          {inv.invoiceNumber}
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {stu?.fullName || inv.studentId}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {stu ? `${stu.gradeLevel}-${stu.section}` : ''} · {inv.term}
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">{inv.category}</td>
                        <td className="px-4 py-2.5 font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400 whitespace-nowrap">
                          {inv.dueDate}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-900 tabular-nums dark:text-slate-100 whitespace-nowrap">
                          {formatCurrency(inv.amountDue)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs text-emerald-700 tabular-nums dark:text-emerald-400 whitespace-nowrap">
                          {formatCurrency(inv.amountPaid)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs font-medium text-slate-900 tabular-nums dark:text-slate-100 whitespace-nowrap">
                          {formatCurrency(balance)}
                        </td>
                        <td className={`px-4 py-2.5 text-xs font-medium ${tone} whitespace-nowrap`}>
                          {inv.status}
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          {balance > 0 ? (
                            <button
                              type="button"
                              onClick={() => {
                                setPayingInvoiceId(payingInvoiceId === inv.id ? null : inv.id);
                                setPaymentAmount(String(balance));
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 dark:border-slate-700 dark:text-blue-400 dark:hover:bg-blue-950/30"
                            >
                              <CreditCard className="h-3.5 w-3.5" />
                              <span>{t('uems.recordPayment')}</span>
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">{t('uems.settled')}</span>
                          )}
                        </td>
                      </tr>
                      {payingInvoiceId === inv.id && (
                        <tr className="bg-slate-50 dark:bg-slate-950/60">
                          <td colSpan={9} className="px-4 py-3">
                            <form
                              onSubmit={(e) => void handlePaySubmit(e, inv)}
                              className="flex flex-wrap items-center justify-end gap-3"
                            >
                              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                                {inv.invoiceNumber} ({formatCurrency(balance)}):
                              </span>
                              <input
                                type="number"
                                min={1}
                                max={balance}
                                required
                                value={paymentAmount}
                                onChange={(e) => setPaymentAmount(e.target.value)}
                                className="w-36 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                              />
                              <button
                                type="submit"
                                disabled={saving}
                                className="rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-800 dark:bg-blue-600"
                              >
                                {t('common.save')}
                              </button>
                              <button
                                type="button"
                                onClick={() => setPayingInvoiceId(null)}
                                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-white dark:border-slate-700 dark:text-slate-300"
                              >
                                {t('common.cancel')}
                              </button>
                            </form>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('uems.incomeExpenseTitle')}
            </h2>
            <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
              {workspace.financeTransactions.length} {t('uems.recordsCount')}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400">
                  <th className="px-4 py-2.5">{t('uems.dueDate')}</th>
                  <th className="px-4 py-2.5">{t('uems.typeLabel')}</th>
                  <th className="px-4 py-2.5">{t('uems.category')}</th>
                  <th className="px-4 py-2.5">{t('uems.description')}</th>
                  <th className="px-4 py-2.5 text-right">{t('uems.amountEtb')}</th>
                  <th className="px-4 py-2.5">{t('uems.recordedBy')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {workspace.financeTransactions.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400 whitespace-nowrap">
                      {tx.transactionDate}
                    </td>
                    <td
                      className={`px-4 py-2.5 text-xs font-medium uppercase ${
                        tx.transactionType === 'income'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-700 dark:text-red-400'
                      }`}
                    >
                      {tx.transactionType}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">{tx.category}</td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{tx.description}</td>
                    <td
                      className={`px-4 py-2.5 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${
                        tx.transactionType === 'income'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-700 dark:text-red-400'
                      }`}
                    >
                      {tx.transactionType === 'income' ? '+' : '-'}
                      {formatCurrency(tx.amount, tx.currency)}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-500 dark:text-slate-400">{tx.enteredBy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
