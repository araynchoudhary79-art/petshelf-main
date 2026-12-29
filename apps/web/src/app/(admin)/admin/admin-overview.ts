import {
  fetchAdminCustomers,
  fetchAdminSellers,
  type AdminCustomerItem,
  type AdminSellerItem,
} from "../_lib/admin-directory-api";

export interface AdminPhase1Summary {
  pendingKycCount: number;
  activeSellersCount: number;
  totalCustomersCount: number;
  suspendedAccountsCount: number;
}

export function mapAdminPhase1Summary(params: {
  sellers: readonly AdminSellerItem[];
  sellersTotal: number;
  customers: readonly AdminCustomerItem[];
  customersTotal: number;
}): AdminPhase1Summary {
  const pendingKycCount = params.sellers.filter(
    (s) => s.kycStatus === "PENDING" || s.kycStatus === "UNDER_REVIEW",
  ).length;
  const activeSellersCount = params.sellers.filter((s) => s.operationalStatus === "ACTIVE").length;
  const suspendedSellers = params.sellers.filter((s) => s.operationalStatus === "SUSPENDED").length;
  const suspendedCustomers = params.customers.filter((c) => c.status === "SUSPENDED").length;

  return {
    pendingKycCount,
    activeSellersCount,
    totalCustomersCount: params.customersTotal,
    suspendedAccountsCount: suspendedSellers + suspendedCustomers,
  };
}

export async function fetchAdminPhase1Summary(
  fetchFn: typeof fetch = fetch,
  apiBaseUrl?: string | undefined,
): Promise<AdminPhase1Summary> {
  const [sellersRes, customersRes] = await Promise.all([
    fetchAdminSellers({ page: 1, limit: 100 }, fetchFn, apiBaseUrl),
    fetchAdminCustomers({ page: 1, limit: 100 }, fetchFn, apiBaseUrl),
  ]);

  return mapAdminPhase1Summary({
    sellers: sellersRes.items,
    sellersTotal: sellersRes.meta.total,
    customers: customersRes.items,
    customersTotal: customersRes.meta.total,
  });
}
