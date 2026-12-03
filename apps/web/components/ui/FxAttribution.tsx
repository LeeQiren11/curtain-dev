/** ExchangeRate-API 开放接口要求在使用其汇率的页面注明来源（lib/pricing/fx.ts） */
export function FxAttribution() {
  return (
    <a href="https://www.exchangerate-api.com" target="_blank" rel="noopener noreferrer" className="text-xs text-gray-500 underline">
      Rates By Exchange Rate API
    </a>
  );
}
