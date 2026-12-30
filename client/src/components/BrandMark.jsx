export default function BrandMark({ brand, compact }) {
  return (
    <div className="flex items-center gap-3">
      {brand?.logo ? (
        <img alt="" className="h-10 w-10 rounded-xl object-contain" src={brand.logo} />
      ) : (
        <span className="grid h-10 w-10 place-items-center rounded-2xl bg-brand text-xl font-black text-white shadow-lg shadow-lavender/40">
          S
        </span>
      )}
      {!compact && (
        <div className="min-w-0">
          <p className="truncate text-base font-black tracking-tight text-ink">
            {brand?.shop_name || 'Shopcoholic'}
          </p>
          <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-brand">CRM &amp; Loyalty</p>
        </div>
      )}
    </div>
  );
}
