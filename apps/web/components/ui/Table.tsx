import type { ReactNode } from "react";

/** 表格：外层可横向滚动，表头弹性宽度（7.5：不写死宽度）。数字列请传 numeric。 */
export type Column<T> = { key: string; header: ReactNode; cell: (row: T) => ReactNode; numeric?: boolean };

export function Table<T>({ columns, rows, rowKey, empty }: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  empty?: ReactNode;
}) {
  return (
    <div className="w-full overflow-x-auto border-t border-ink">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-gray-100 text-left text-gray-700">
            {columns.map((c) => (
              <th key={c.key} className={`px-3 py-3 font-medium ${c.numeric ? "text-right" : ""}`}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="px-3 py-8 text-center text-gray-500">
                {empty}
              </td>
            </tr>
          ) : (
            rows.map((r) => (
              <tr key={rowKey(r)} className="border-b border-gray-100">
                {columns.map((c) => (
                  <td key={c.key} className={`px-3 py-3 ${c.numeric ? "text-right tabular-nums" : ""}`}>
                    {c.cell(r)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
