import Link from "next/link";
export default function NotFound() {
  return (
    <main id="main" className="mx-auto max-w-5xl px-8 py-24">
      <h1 className="text-5xl font-bold">Page not found</h1>
      <p className="my-6 text-lg">
        The address may have changed, or this listing may no longer be available.
      </p>
      <div className="flex flex-wrap items-center gap-8">
        <Link href="/" className="hb-button">
          Hot Beam Productions
        </Link>
        <Link href="/work">Our work</Link>
        <Link href="/rentals">Equipment rentals</Link>
        <Link href="/contact">Contact us</Link>
      </div>
    </main>
  );
}
