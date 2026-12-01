export default function MenuLoading() {
  return (
    <section className="section menu-page">
      <div className="container">
        <div className="skeleton skeleton--search" />
        <div className="skeleton-row"><span className="skeleton skeleton--pill" /><span className="skeleton skeleton--pill" /><span className="skeleton skeleton--pill" /></div>
        <div className="product-grid">
          {Array.from({ length: 8 }, (_, index) => <div className="skeleton-card" key={index}><span className="skeleton skeleton--image" /><span className="skeleton skeleton--line" /><span className="skeleton skeleton--line skeleton--short" /></div>)}
        </div>
      </div>
    </section>
  );
}
