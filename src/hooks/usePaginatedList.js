import { useInfiniteQuery } from "@tanstack/react-query";

/**
 * カーソルベースのページネーションリストを取得するフック。
 * list({sort, limit, cursor}) が {items, next_cursor, has_more} を返す前提で、
 * 全ページを平坦化して items 配列として返す。
 *
 * @param {object} opts
 * @param {Array} opts.queryKey - React Query の queryKey
 * @param {function} opts.queryFn - ({sort, limit, cursor}) => page オブジェクトを返す関数
 * @param {string} opts.sort - ソート順
 * @param {number} [opts.limit=100] - 1ページあたりの取得件数
 * @param {boolean} [opts.enabled] - クエリを実行するかどうか
 * @param {number} [opts.refetchInterval] - 自動再取得間隔(ms)
 */
export function usePaginatedList({ queryKey, queryFn, sort, limit = 100, enabled, refetchInterval }) {
  const result = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => queryFn({ sort, limit, cursor: pageParam }),
    getNextPageParam: (lastPage) => (lastPage?.has_more ? lastPage.next_cursor : undefined),
    initialPageParam: undefined,
    enabled,
    refetchInterval,
  });

  const items = result.data?.pages?.flatMap((p) => p.items) ?? [];

  return {
    ...result,
    items,
  };
}