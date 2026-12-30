import { MainLayout } from '@/components/layout';
import { TransactionsList } from '@/components/transactions';

export default function TransactionsPage() {
  return (
    <MainLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white">עסקאות</h1>
            <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400 mt-1">היסטוריית כל העסקאות בתיק</p>
          </div>
          <div className="grid grid-cols-2 sm:flex gap-2.5">
            <a 
              href="/import?tab=manual"
              className="px-4 py-2.5 sm:py-2 min-h-[44px] sm:min-h-0 flex items-center justify-center text-sm font-medium border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 rounded-xl hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
            >
              הוסף עסקה
            </a>
            <a 
              href="/import"
              className="px-4 py-2.5 sm:py-2 min-h-[44px] sm:min-h-0 flex items-center justify-center text-sm font-medium bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition-colors"
            >
              ייבוא מאקסל
            </a>
          </div>
        </div>

        <TransactionsList />
      </div>
    </MainLayout>
  );
}
