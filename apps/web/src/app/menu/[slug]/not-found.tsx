import Link from "next/link";

export default function ProductNotFound() {
  return (
    <section className="empty-state empty-state--page">
      <span>🧋</span>
      <h1>Ly này đang trốn đâu mất rồi!</h1>
      <p>Món bạn tìm chưa có trong thực đơn hoặc đường dẫn không còn hợp lệ.</p>
      <Link className="button button--primary" href="/menu">Quay lại thực đơn</Link>
    </section>
  );
}
