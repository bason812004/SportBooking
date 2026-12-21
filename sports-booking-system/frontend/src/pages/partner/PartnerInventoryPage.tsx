import { useEffect, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Boxes, AlertTriangle, ArrowUpRight, ArrowDownLeft, RefreshCw, History, ShieldAlert, DollarSign, Edit3, Sparkles, PackagePlus } from "lucide-react";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import { SortableTh } from "../../components/common/SortableTh";
import { ServiceImage } from "../../components/common/ServiceImage";
import { useUrlSort } from "../../hooks/useUrlSort";
import {
  inventoryApi,
  type InventoryItem,
  type InventoryPagination,
  type InventorySummary,
  type InventoryTransaction,
  type ReorderSuggestion,
  type TransactionQuery
} from "../../features/inventory/api/inventoryApi";
import { serviceApi, type ServiceCategory } from "../../features/services/api/serviceApi";
import { partnerApi } from "../../features/partner/api/partnerApi";
import { useAuth } from "../../features/auth/hooks/useAuth";
import type { Court } from "../../types/api";
import { formatMoney } from "../../utils/formatters";
import { useDebounce } from "../../hooks/useDebounce";
import { StaffSalesRentalHistory } from "../../features/inventory/components/StaffSalesRentalHistory";

const PAGE_SIZE = 10;

type SortField = "serviceName" | "courtName" | "categoryName" | "quantity" | "costPrice" | "price" | "stockValue";
const SORT_FIELDS: SortField[] = ["serviceName", "courtName", "categoryName", "quantity", "costPrice", "price", "stockValue"];

type StockQueryData = { summary: InventorySummary; items: InventoryItem[]; pagination: InventoryPagination };

const TX_TYPE_LABELS: Record<string, string> = {
  IMPORT: "Nhập kho",
  SALE: "Bán",
  RENTAL_OUT: "Cho thuê",
  RENTAL_IN: "Trả đồ thuê",
  ADJUSTMENT: "Điều chỉnh",
  DAMAGED: "Hỏng",
  LOST: "Mất"
};

/** Signed change a history row made: ADJUSTMENT rows already hold +/-; the others are in or out by type. */
function txChange(tx: { type: string; quantity: number }) {
  if (tx.type === "ADJUSTMENT") return tx.quantity;
  return ["IMPORT", "RENTAL_IN"].includes(tx.type) ? tx.quantity : -tx.quantity;
}

export function PartnerInventoryPage() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const isPartner = user?.role === "PARTNER";
  const [filterStatus, setFilterStatus] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [courtId, setCourtId] = useState("");
  const [page, setPage] = useState(1);
  // Partner: stock, the stock ledger, reorder suggestions. Staff: stock, and what their court sold and rented out.
  const [activeTab, setActiveTab] = useState<"STOCK" | "TRANSACTIONS" | "SUGGESTIONS" | "SALES_RENTALS">("STOCK");

  const { sortField, sortOrder, handleSort: sortBy } = useUrlSort<SortField>({
    fields: SORT_FIELDS,
    default: { field: "serviceName", order: "asc" }
  });
  const handleSort = (field: SortField) => {
    setPage(1);
    sortBy(field);
  };

  // Adjust Modal
  const [isAdjustModalOpen, setIsAdjustModalOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState<InventoryItem | null>(null);
  // "Nhập nhanh" from a reorder suggestion reuses this modal but creates a purchase order,
  // so the restock shows up in the purchase history instead of as a bare stock adjustment.
  const [reorderMode, setReorderMode] = useState(false);
  const [adjustForm, setAdjustForm] = useState({
    type: "IMPORT",
    quantity: 10,
    unitCost: 0,
    note: ""
  });

  // Only the settled value reaches the query key, so typing no longer fires a request per keystroke.
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  // Page/filter/sort changes only re-fetch the stock list — pulling in the 50-row transaction
  // history on every page click was doubling round-trips for data that hadn't changed.
  // Transactions and reorder suggestions are their own queries, refreshed only when an action
  // actually creates new ones.
  const stockKey = [
    "partner-inventory",
    { page, status: filterStatus, search: debouncedSearch, categoryId, courtId, sortField, sortOrder }
  ] as const;

  const stockQuery = useQuery({
    queryKey: stockKey,
    queryFn: () =>
      inventoryApi.getSummary({
        page,
        limit: PAGE_SIZE,
        status: filterStatus === "ALL" ? undefined : filterStatus,
        search: debouncedSearch || undefined,
        categoryId: categoryId || undefined,
        courtId: courtId || undefined,
        sortBy: sortField ?? undefined,
        sortOrder
      }),
    // Keeps the current table on screen while a new page/filter loads instead of emptying it.
    placeholderData: keepPreviousData
  });

  // Each court (cụm sân) restocks on its own: the court filter narrows history and suggestions too.
  // The server pins a receptionist to their court, so only a partner's choice is sent.
  const scopedCourtId = isPartner ? courtId || undefined : undefined;
  // The partner's stock ledger, a page at a time, by kind of line, product and days (and the court filter).
  const [txType, setTxType] = useState<NonNullable<TransactionQuery["type"]>>("");
  const [txSearchText, setTxSearchText] = useState("");
  const txSearch = useDebounce(txSearchText.trim(), 300);
  const [txFrom, setTxFrom] = useState("");
  const [txTo, setTxTo] = useState("");
  const [txPage, setTxPage] = useState(1);
  useEffect(() => setTxPage(1), [txType, txSearch, txFrom, txTo, scopedCourtId]);
  const transactionsQuery = useQuery({
    queryKey: ["inventory-transactions", { courtId: scopedCourtId, type: txType, search: txSearch, from: txFrom, to: txTo, page: txPage }],
    queryFn: () =>
      inventoryApi.getTransactions({
        courtId: scopedCourtId,
        type: txType,
        search: txSearch,
        from: txFrom || undefined,
        to: txTo || undefined,
        page: txPage
      }),
    enabled: isPartner,
    placeholderData: keepPreviousData
  });
  // Heavier consumption-velocity query, kept separate so it never holds up the stock table.
  // Reorder suggestions lead to buying stock in, which is the partner's: staff only look at stock.
  const suggestionsQuery = useQuery({
    queryKey: ["inventory-suggestions", { courtId: scopedCourtId }],
    queryFn: () => inventoryApi.getReorderSuggestions(scopedCourtId),
    enabled: isPartner
  });
  const categoriesQuery = useQuery({ queryKey: ["service-categories"], queryFn: serviceApi.getCategories });
  // /api/partner/* is PARTNER-only, and this page is also mounted at /recipient/inventory.
  // A receptionist runs exactly one court and the server already pins their queries to it, so the
  // court filter is both forbidden and pointless for them.
  const courtsQuery = useQuery({ queryKey: ["partner-courts"], queryFn: partnerApi.courts, enabled: isPartner });
  // Same product names repeat across courts, so the court tells suggestion rows apart when viewing all of them.
  const showSuggestionCourt = isPartner && !courtId;

  const summary = stockQuery.data?.summary ?? null;
  const items = stockQuery.data?.items ?? [];
  const pagination = stockQuery.data?.pagination ?? null;
  const transactions = transactionsQuery.data?.items ?? [];
  const txPagination = transactionsQuery.data?.pagination;
  const suggestions = suggestionsQuery.data ?? [];
  const categories = categoriesQuery.data ?? [];
  const courts = courtsQuery.data ?? [];

  const changeFilter = (status: string) => {
    setFilterStatus(status);
    setPage(1);
  };

  const handleOpenAdjust = (item: InventoryItem) => {
    setSelectedItem(item);
    setReorderMode(false);
    setAdjustForm({
      type: "IMPORT",
      quantity: 10,
      unitCost: item.costPrice,
      note: ""
    });
    setIsAdjustModalOpen(true);
  };

  const handleReorderSubmit = async (status: "ORDERED" | "COMPLETED") => {
    if (!selectedItem) return;
    try {
      const po = await inventoryApi.createPurchaseOrder({
        note: adjustForm.note,
        items: [{ serviceId: selectedItem.serviceId, quantity: Number(adjustForm.quantity), unitCost: Number(adjustForm.unitCost) }],
        status
      });
      setIsAdjustModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ["inventory-transactions"] });
      queryClient.invalidateQueries({ queryKey: ["inventory-suggestions"] });
      queryClient.invalidateQueries({ queryKey: ["partner-inventory"] });
      toast.success(
        status === "COMPLETED"
          ? `Đã nhập kho theo đơn ${po.orderCode}.`
          : `Đã tạo đơn đặt hàng ${po.orderCode}. Xác nhận nhận hàng ở mục Nhập hàng & NCC.`
      );
    } catch (err: any) {
      toast.error(err.message || "Lỗi tạo đơn nhập hàng");
    }
  };

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem) return;
    if (reorderMode) {
      const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
      return handleReorderSubmit(submitter?.value === "ORDERED" ? "ORDERED" : "COMPLETED");
    }
    try {
      const result = await inventoryApi.adjustStock({
        serviceId: selectedItem.serviceId,
        type: adjustForm.type,
        quantity: Number(adjustForm.quantity),
        unitCost: Number(adjustForm.unitCost),
        note: adjustForm.note
      });
      setIsAdjustModalOpen(false);
      // Patch the one row from the server-computed quantity instead of reloading the whole table.
      queryClient.setQueryData<StockQueryData>(stockKey, (old) =>
        old
          ? {
              ...old,
              items: old.items.map((item) =>
                item.serviceId === result.serviceId
                  ? {
                      ...item,
                      quantity: result.newQuantity,
                      stockValue: result.newQuantity * item.costPrice,
                      status:
                        result.newQuantity === 0
                          ? "OUT_OF_STOCK"
                          : result.newQuantity <= item.minimumStock
                          ? "LOW_STOCK"
                          : "NORMAL"
                    }
                  : item
              )
            }
          : old
      );
      // The totals row and these two lists are derived server-side; refresh them in the
      // background so the table itself never blanks.
      queryClient.invalidateQueries({ queryKey: ["inventory-transactions"] });
      queryClient.invalidateQueries({ queryKey: ["inventory-suggestions"] });
      queryClient.invalidateQueries({ queryKey: ["partner-inventory"] });
      toast.success("Đã cập nhật tồn kho.");
    } catch (err: any) {
      toast.error(err.message || "Lỗi điều chỉnh tồn kho");
    }
  };

  const handleQuickReorder = (s: ReorderSuggestion) => {
    setSelectedItem({
      serviceId: s.serviceId,
      serviceName: s.serviceName,
      categoryName: "",
      unit: s.unit,
      quantity: s.quantity,
      minimumStock: s.minimumStock,
      costPrice: s.costPrice,
      price: 0,
      stockValue: 0,
      status: "LOW_STOCK"
    });
    setReorderMode(true);
    setAdjustForm({
      type: "IMPORT",
      quantity: s.suggestedQuantity,
      unitCost: s.costPrice,
      note: "Nhập theo gợi ý tự động"
    });
    setIsAdjustModalOpen(true);
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-black text-slate-900">Quản Lý Tồn Kho & Hàng Hóa</h1>
          <p className="text-sm font-medium text-slate-600">
            {isPartner
              ? "Theo dõi số lượng tồn kho, cảnh báo sắp hết hàng, giá vốn và lịch sử xuất nhập kho."
              : "Số tồn của sân bạn quản lý. Hàng bán cho khách được trừ khỏi kho tự động; việc nhập hàng do đối tác thực hiện."}
          </p>
        </div>
        <Button
          className="flex items-center gap-2 bg-[#02712a] text-white"
          onClick={() => {
            queryClient.invalidateQueries({ queryKey: ["partner-inventory"] });
            queryClient.invalidateQueries({ queryKey: ["inventory-transactions"] });
            queryClient.invalidateQueries({ queryKey: ["inventory-suggestions"] });
            queryClient.invalidateQueries({ queryKey: ["inventory-sales"] });
            queryClient.invalidateQueries({ queryKey: ["inventory-rentals"] });
          }}
        >
          <RefreshCw className={`h-4 w-4 ${stockQuery.isFetching ? "animate-spin" : ""}`} /> Làm mới dữ liệu
        </Button>
      </div>

      {/* Summary Cards */}
      {summary && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">Tổng sản phẩm</span>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                <Boxes className="h-5 w-5" />
              </div>
            </div>
            <p className="mt-2 text-2xl font-extrabold text-slate-900">{summary.totalProducts}</p>
            <p className="mt-1 text-xs font-semibold text-slate-600">Tổng số lượng: {summary.totalItems} đơn vị</p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">Giá trị kho (Giá vốn)</span>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <DollarSign className="h-5 w-5" />
              </div>
            </div>
            <p className="mt-2 text-2xl font-extrabold text-[#02712a]">{formatMoney(summary.totalStockValue)}</p>
            <p className="mt-1 text-xs font-semibold text-slate-600">Dựa trên giá nhập hàng hiện tại</p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">Cảnh báo sắp hết</span>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                <AlertTriangle className="h-5 w-5" />
              </div>
            </div>
            <p className="mt-2 text-2xl font-extrabold text-amber-600">{summary.lowStockCount}</p>
            <p className="mt-1 text-xs font-semibold text-slate-600">Sản phẩm ≤ Mức tồn tối thiểu</p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">Đã hết hàng</span>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
                <ShieldAlert className="h-5 w-5" />
              </div>
            </div>
            <p className="mt-2 text-2xl font-extrabold text-rose-600">{summary.outOfStockCount}</p>
            <p className="mt-1 text-xs font-semibold text-slate-600">Cần nhập thêm ngay</p>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex border-b border-slate-200">
        <button
          onClick={() => setActiveTab("STOCK")}
          className={`flex items-center gap-2 border-b-2 px-6 py-3 text-sm font-bold transition ${
            activeTab === "STOCK"
              ? "border-[#02712a] text-[#02712a]"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          <Boxes className="h-4 w-4" /> Danh sách tồn kho
        </button>
        {isPartner ? (
        <button
          onClick={() => setActiveTab("TRANSACTIONS")}
          className={`flex items-center gap-2 border-b-2 px-6 py-3 text-sm font-bold transition ${
            activeTab === "TRANSACTIONS"
              ? "border-[#02712a] text-[#02712a]"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          <History className="h-4 w-4" /> Lịch sử xuất/nhập
        </button>
        ) : (
        <button
          onClick={() => setActiveTab("SALES_RENTALS")}
          className={`flex items-center gap-2 border-b-2 px-6 py-3 text-sm font-bold transition ${
            activeTab === "SALES_RENTALS"
              ? "border-[#02712a] text-[#02712a]"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          <History className="h-4 w-4" /> Lịch sử bán &amp; cho thuê
        </button>
        )}
        {isPartner ? (
        <button
          onClick={() => setActiveTab("SUGGESTIONS")}
          className={`flex items-center gap-2 border-b-2 px-6 py-3 text-sm font-bold transition ${
            activeTab === "SUGGESTIONS"
              ? "border-[#02712a] text-[#02712a]"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          <Sparkles className="h-4 w-4" /> Gợi ý nhập hàng{suggestions.length > 0 ? ` (${suggestions.length})` : ""}
        </button>
        ) : null}
      </div>

      {activeTab === "STOCK" && (
        <div className="space-y-4">
          {/* Quick Filter Buttons */}
          <div className="flex gap-2">
            <button
              onClick={() => changeFilter("ALL")}
              className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
                filterStatus === "ALL" ? "bg-slate-900 text-white" : "bg-white text-slate-700 border border-slate-200"
              }`}
            >
              Tất cả
            </button>
            <button
              onClick={() => changeFilter("LOW_STOCK")}
              className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
                filterStatus === "LOW_STOCK" ? "bg-amber-600 text-white" : "bg-white text-slate-700 border border-slate-200"
              }`}
            >
              Sắp hết hàng ({summary?.lowStockCount || 0})
            </button>
            <button
              onClick={() => changeFilter("OUT_OF_STOCK")}
              className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
                filterStatus === "OUT_OF_STOCK" ? "bg-rose-600 text-white" : "bg-white text-slate-700 border border-slate-200"
              }`}
            >
              Hết hàng ({summary?.outOfStockCount || 0})
            </button>
          </div>

          {/* Search & Category Filter */}
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Tìm kiếm"
              value={search}
              onChange={(e) => {
                setPage(1);
                setSearch(e.target.value);
              }}
              placeholder="Tên sản phẩm"
            />
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-slate-700">Danh mục</label>
              <select
                className="w-full rounded-xl border border-slate-300 p-2.5 text-sm font-semibold focus:border-green-600 focus:outline-none"
                value={categoryId}
                onChange={(e) => {
                  setPage(1);
                  setCategoryId(e.target.value);
                }}
              >
                <option value="">Tất cả danh mục</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>{cat.name}</option>
                ))}
              </select>
            </div>
            {/* Each court keeps its own stock row per product, so the same name repeats across
                courts — this filter is what makes those rows tellable apart. */}
            {isPartner ? (
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-slate-700">Sân</label>
              <select
                className="w-full rounded-xl border border-slate-300 p-2.5 text-sm font-semibold focus:border-green-600 focus:outline-none"
                value={courtId}
                onChange={(e) => {
                  setPage(1);
                  setCourtId(e.target.value);
                }}
              >
                <option value="">Tất cả sân</option>
                {courts.map((court) => (
                  <option key={court.id} value={court.id}>{court.name}</option>
                ))}
              </select>
            </div>
            ) : null}
          </div>

          {/* Table */}
          {/* Column names stay on one line; a narrow screen scrolls the table sideways instead of cutting columns off. */}
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-left text-sm text-slate-700">
              <thead className="whitespace-nowrap bg-slate-50 text-xs uppercase font-extrabold text-slate-600 border-b border-slate-200">
                <tr>
                  <SortableTh label="Sản phẩm" field="serviceName" sortField={sortField} sortOrder={sortOrder} onSort={handleSort} />
                  <SortableTh label="Sân" field="courtName" sortField={sortField} sortOrder={sortOrder} onSort={handleSort} />
                  <SortableTh label="Danh mục" field="categoryName" sortField={sortField} sortOrder={sortOrder} onSort={handleSort} />
                  <SortableTh label="Số lượng tồn" field="quantity" sortField={sortField} sortOrder={sortOrder} onSort={handleSort} />
                  <SortableTh label="Giá vốn (Nhập)" field="costPrice" sortField={sortField} sortOrder={sortOrder} onSort={handleSort} />
                  <SortableTh label="Giá bán" field="price" sortField={sortField} sortOrder={sortOrder} onSort={handleSort} />
                  <SortableTh label="Tổng giá trị tồn" field="stockValue" sortField={sortField} sortOrder={sortOrder} onSort={handleSort} />
                  <th className="p-4">Trạng thái</th>
                  {isPartner ? <th className="p-4 text-right">Thao tác</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-semibold">
                {items.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="p-8 text-center text-slate-500 font-normal">
                      Không có sản phẩm nào phù hợp
                    </td>
                  </tr>
                ) : (
                  items.map((item) => (
                    <tr key={item.serviceId} className="hover:bg-slate-50/80 transition">
                      <td className="p-4 font-bold text-slate-900">
                        <div className="flex items-center gap-2.5">
                          <ServiceImage
                            src={item.imageUrl}
                            alt={item.serviceName}
                            className="h-9 w-9 shrink-0 rounded-lg"
                            fallback={
                              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs font-black text-slate-400">
                                {item.serviceName.charAt(0)}
                              </div>
                            }
                          />
                          <span>{item.serviceName}</span>
                        </div>
                      </td>
                      <td className="p-4 text-slate-600">
                        {item.courtName ?? <span className="text-slate-400">Chưa gán sân</span>}
                      </td>
                      <td className="p-4 text-slate-600">{item.categoryName}</td>
                      <td className="p-4">
                        <span className="text-base font-extrabold text-slate-900">{item.quantity}</span>{" "}
                        <span className="text-xs text-slate-500">{item.unit}</span>
                      </td>
                      <td className="p-4">{formatMoney(item.costPrice)}</td>
                      <td className="p-4 text-[#02712a]">{formatMoney(item.price)}</td>
                      <td className="p-4 font-bold text-slate-900">{formatMoney(item.stockValue)}</td>
                      <td className="p-4">
                        {item.status === "OUT_OF_STOCK" && (
                          <span className="rounded-full bg-rose-100 px-2.5 py-1 text-xs font-extrabold text-rose-700">
                            Hết hàng
                          </span>
                        )}
                        {item.status === "LOW_STOCK" && (
                          <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-extrabold text-amber-700">
                            Sắp hết
                          </span>
                        )}
                        {item.status === "NORMAL" && (
                          <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-extrabold text-emerald-700">
                            Đủ hàng
                          </span>
                        )}
                      </td>
                      {isPartner ? (
                      <td className="p-4 text-right">
                        <button
                          onClick={() => handleOpenModalAdjust(item)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-1.5 text-xs font-extrabold text-[#02712a] transition hover:bg-[#02712a] hover:text-white hover:border-[#02712a] shadow-sm active:scale-95"
                        >
                          <Edit3 className="h-3.5 w-3.5" /> Điều chỉnh kho
                        </button>
                      </td>
                      ) : null}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-end gap-3">
            <Button variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Trang trước</Button>
            <span>Trang {pagination?.page}/{Math.max(pagination?.totalPages ?? 1, 1)}</span>
            <Button variant="secondary" disabled={page >= (pagination?.totalPages ?? 1)} onClick={() => setPage(page + 1)}>Trang sau</Button>
          </div>
        </div>
      )}

      {isPartner && activeTab === "TRANSACTIONS" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
            <label className="block">
              <span className="mb-1 block text-xs font-bold uppercase text-slate-700">Loại</span>
              <select
                value={txType}
                onChange={(e) => setTxType(e.target.value as NonNullable<TransactionQuery["type"]>)}
                className="h-10 rounded-xl border border-slate-300 px-3 text-sm font-semibold focus:border-green-600 focus:outline-none"
              >
                <option value="">Tất cả</option>
                {Object.entries(TX_TYPE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
            <label className="block min-w-[12rem] flex-1">
              <span className="mb-1 block text-xs font-bold uppercase text-slate-700">Sản phẩm</span>
              <input
                value={txSearchText}
                onChange={(e) => setTxSearchText(e.target.value)}
                placeholder="Tên sản phẩm"
                className="h-10 w-full rounded-xl border border-slate-300 px-3 text-sm focus:border-green-600 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-bold uppercase text-slate-700">Từ ngày</span>
              <input type="date" value={txFrom} max={txTo || undefined} onChange={(e) => setTxFrom(e.target.value)} className="h-10 rounded-xl border border-slate-300 px-3 text-sm font-semibold focus:border-green-600 focus:outline-none" />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-bold uppercase text-slate-700">Đến ngày</span>
              <input type="date" value={txTo} min={txFrom || undefined} onChange={(e) => setTxTo(e.target.value)} className="h-10 rounded-xl border border-slate-300 px-3 text-sm font-semibold focus:border-green-600 focus:outline-none" />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-bold uppercase text-slate-700">Cụm sân</span>
              <select
                value={courtId}
                onChange={(e) => {
                  setPage(1);
                  setCourtId(e.target.value);
                }}
                className="h-10 rounded-xl border border-slate-300 px-3 text-sm font-semibold focus:border-green-600 focus:outline-none"
              >
                <option value="">Tất cả cụm sân</option>
                {courts.map((court) => (
                  <option key={court.id} value={court.id}>{court.name}</option>
                ))}
              </select>
            </label>
            {txType || txSearchText || txFrom || txTo ? (
              <button
                type="button"
                onClick={() => {
                  setTxType("");
                  setTxSearchText("");
                  setTxFrom("");
                  setTxTo("");
                }}
                className="h-10 rounded-xl px-3 text-sm font-semibold text-slate-600 hover:bg-slate-100"
              >
                Xoá lọc
              </button>
            ) : null}
            {txPagination ? <span className="ml-auto self-center text-xs font-semibold text-slate-500">{txPagination.total} dòng</span> : null}
          </div>
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-left text-sm text-slate-700">
            <thead className="bg-slate-50 text-xs uppercase font-extrabold text-slate-600 border-b border-slate-200">
              <tr>
                <th className="p-4">Thời gian</th>
                <th className="p-4">Sản phẩm</th>
                <th className="p-4">Loại giao dịch</th>
                <th className="p-4">Số lượng</th>
                <th className="p-4">Giá vốn đơn vị</th>
                <th className="p-4">Ghi chú</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-semibold">
              {transactions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-slate-500 font-normal">
                    Chưa có giao dịch tồn kho nào được ghi nhận
                  </td>
                </tr>
              ) : (
                transactions.map((tx) => {
                  const change = txChange(tx);
                  return (
                  <tr key={tx.id} className="hover:bg-slate-50/80 transition">
                    <td className="p-4 text-xs text-slate-500">{new Date(tx.createdAt).toLocaleString("vi-VN")}</td>
                    <td className="p-4 font-bold text-slate-900">{tx.service?.name}</td>
                    <td className="p-4">
                      {change >= 0 ? (
                        <span className="inline-flex items-center gap-1 font-bold text-emerald-600">
                          <ArrowDownLeft className="h-4 w-4" /> Nhập kho ({TX_TYPE_LABELS[tx.type] ?? tx.type})
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-bold text-rose-600">
                          <ArrowUpRight className="h-4 w-4" /> Xuất kho ({TX_TYPE_LABELS[tx.type] ?? tx.type})
                        </span>
                      )}
                    </td>
                    <td className={`p-4 font-extrabold text-base ${change >= 0 ? "text-emerald-700" : "text-rose-700"}`}>
                      {change > 0 ? "+" : change < 0 ? "-" : ""}
                      {Math.abs(change)} {tx.service?.unit}
                    </td>
                    <td className="p-4">{formatMoney(tx.unitCost)}</td>
                    <td className="p-4 text-xs text-slate-500">{tx.note || "---"}</td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
          {txPagination && txPagination.totalPages > 1 ? (
            <div className="flex items-center justify-end gap-2 text-sm">
              <Button variant="secondary" disabled={txPage <= 1} onClick={() => setTxPage(txPage - 1)}>Trang trước</Button>
              <span className="font-semibold text-slate-600">Trang {txPage}/{txPagination.totalPages}</span>
              <Button variant="secondary" disabled={txPage >= txPagination.totalPages} onClick={() => setTxPage(txPage + 1)}>Trang sau</Button>
            </div>
          ) : null}
        </div>
      )}

      {!isPartner && activeTab === "SALES_RENTALS" && <StaffSalesRentalHistory />}

      {isPartner && activeTab === "SUGGESTIONS" && (
        <div className="space-y-3">
          {isPartner ? (
            <div className="flex flex-wrap items-center gap-3">
              <label className="text-xs font-bold uppercase text-slate-700">Cụm sân</label>
              <select
                className="rounded-xl border border-slate-300 p-2 text-sm font-semibold focus:border-green-600 focus:outline-none"
                value={courtId}
                onChange={(e) => {
                  setPage(1);
                  setCourtId(e.target.value);
                }}
              >
                <option value="">Tất cả cụm sân</option>
                {courts.map((court) => (
                  <option key={court.id} value={court.id}>{court.name}</option>
                ))}
              </select>
              <span className="text-xs font-medium text-slate-500">
                Mỗi cụm sân nhập hàng riêng — tạo đơn nháp theo cụm ở mục Nhập hàng & NCC.
              </span>
            </div>
          ) : null}
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full min-w-[680px] text-left text-sm text-slate-700">
            <thead className="whitespace-nowrap bg-slate-50 text-xs uppercase font-extrabold text-slate-600 border-b border-slate-200">
              <tr>
                <th className="p-4">Sản phẩm</th>
                {showSuggestionCourt ? <th className="p-4">Cụm sân</th> : null}
                <th className="p-4">Tồn hiện tại</th>
                <th className="p-4">Tốc độ bán/ngày</th>
                <th className="p-4">Dự kiến hết trong</th>
                <th className="p-4">Nên nhập thêm</th>
                <th className="p-4 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-semibold">
              {suggestions.length === 0 ? (
                <tr>
                  <td colSpan={showSuggestionCourt ? 7 : 6} className="p-8 text-center text-slate-500 font-normal">
                    Chưa có sản phẩm nào cần nhập thêm.
                  </td>
                </tr>
              ) : (
                suggestions.map((s) => (
                  <tr key={s.serviceId} className="hover:bg-slate-50/80 transition">
                    <td className="p-4 font-bold text-slate-900">{s.serviceName}</td>
                    {showSuggestionCourt ? <td className="p-4 text-xs text-slate-600">{s.courtName ?? "—"}</td> : null}
                    <td className="p-4">
                      {s.quantity} <span className="text-xs text-slate-500">{s.unit}</span>
                    </td>
                    <td className="p-4">
                      {s.status === "INSUFFICIENT_DATA" ? (
                        <span className="text-xs font-bold text-slate-400">Chưa đủ dữ liệu</span>
                      ) : (
                        `${s.dailyRate} ${s.unit}/ngày`
                      )}
                    </td>
                    <td className="p-4">
                      {s.status === "INSUFFICIENT_DATA" || s.daysRemaining === null ? (
                        <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-extrabold text-amber-700">Sắp/đã hết</span>
                      ) : (
                        <span className={`rounded-full px-2.5 py-1 text-xs font-extrabold ${s.daysRemaining <= 3 ? "bg-rose-100 text-rose-700" : "bg-amber-100 text-amber-700"}`}>
                          ~{s.daysRemaining} ngày
                        </span>
                      )}
                    </td>
                    <td className="p-4 font-extrabold text-base text-slate-900">
                      {s.suggestedQuantity} {s.unit}
                    </td>
                    <td className="p-4 text-right">
                      {/* Creating purchase orders is partner-only; receptionists just see the suggestion. */}
                      {isPartner ? (
                        <button
                          onClick={() => handleQuickReorder(s)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-1.5 text-xs font-extrabold text-[#02712a] transition hover:bg-[#02712a] hover:text-white hover:border-[#02712a] shadow-sm active:scale-95"
                        >
                          <PackagePlus className="h-3.5 w-3.5" /> Nhập nhanh
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        </div>
      )}

      {/* Adjust Stock Modal */}
      <Modal
        isOpen={isAdjustModalOpen}
        onClose={() => setIsAdjustModalOpen(false)}
        title={reorderMode ? `Nhập Hàng Theo Gợi Ý - ${selectedItem?.serviceName}` : `Điều Chỉnh Tồn Kho - ${selectedItem?.serviceName}`}
      >
        <form onSubmit={handleAdjustSubmit} className="space-y-4 pt-2">
          {reorderMode ? (
            <p className="rounded-xl bg-emerald-50 p-3 text-xs font-semibold text-[#02712a]">
              Thao tác này tạo một đơn nhập hàng. Chọn <b>Nhập kho ngay</b> nếu hàng đã có tại sân, hoặc <b>Tạo đơn đặt hàng</b> để
              xác nhận nhận hàng sau ở mục Nhập hàng & NCC.
            </p>
          ) : (
            <div>
              <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Loại thao tác (*)</label>
              <select
                className="w-full rounded-xl border border-slate-300 p-2.5 text-sm font-semibold focus:border-green-600 focus:outline-none"
                value={adjustForm.type}
                onChange={(e) => setAdjustForm({ ...adjustForm, type: e.target.value })}
              >
                <option value="IMPORT">Nhập thêm kho (Kèm điều chỉnh giá nhập)</option>
                <option value="ADJUSTMENT">Thay đổi đặt trực tiếp số lượng tồn</option>
                <option value="SALE">Xuất bán thủ công</option>
                <option value="DAMAGED">Ghi nhận Hỏng hóc</option>
                <option value="LOST">Ghi nhận Thất thoát / Mất</option>
              </select>
            </div>
          )}

          {selectedItem && (
            <p className="text-xs font-semibold text-slate-600">
              Đang có: <b className="text-slate-900">{selectedItem.quantity} {selectedItem.unit}</b>
              {!reorderMode && adjustForm.type === "ADJUSTMENT" && " — nhập số đếm được thực tế, hệ thống ghi phần chênh lệch."}
            </p>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold uppercase text-slate-700 mb-1">
                {reorderMode ? "Số lượng nhập (*)" : adjustForm.type === "ADJUSTMENT" ? "Số lượng thực tế (*)" : "Số lượng (*)"}
              </label>
              <Input
                type="number"
                required
                min={reorderMode || adjustForm.type !== "ADJUSTMENT" ? 1 : 0}
                step={1}
                value={adjustForm.quantity}
                onChange={(e) => setAdjustForm({ ...adjustForm, quantity: Number(e.target.value) })}
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-slate-700 mb-1">{reorderMode ? "Giá nhập (VNĐ)" : "Giá vốn mới (VNĐ)"}</label>
              <Input
                type="number"
                min={0}
                value={adjustForm.unitCost}
                onChange={(e) => setAdjustForm({ ...adjustForm, unitCost: Number(e.target.value) })}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase text-slate-700 mb-1">Ghi chú kiểm kho / Lý do</label>
            <textarea
              rows={3}
              className="w-full rounded-xl border border-slate-300 p-2.5 text-sm focus:border-green-600 focus:outline-none"
              placeholder="VD: Kiểm kê định kỳ, hàng hỏng do móp vỡ..."
              value={adjustForm.note}
              onChange={(e) => setAdjustForm({ ...adjustForm, note: e.target.value })}
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <Button type="button" variant="secondary" onClick={() => setIsAdjustModalOpen(false)}>
              Hủy
            </Button>
            {reorderMode ? (
              <>
                <Button type="submit" value="ORDERED" variant="secondary">
                  Tạo đơn đặt hàng
                </Button>
                <Button type="submit" value="COMPLETED" className="bg-[#02712a] text-white">
                  Nhập kho ngay
                </Button>
              </>
            ) : (
              <Button type="submit" className="bg-[#02712a] text-white">
                Cập nhật kho
              </Button>
            )}
          </div>
        </form>
      </Modal>
    </div>
  );

  function handleOpenModalAdjust(item: InventoryItem) {
    handleOpenAdjust(item);
  }
}
