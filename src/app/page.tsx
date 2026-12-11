export default function Home() {
  return (
    <main className="seasonbed-frame">
      <iframe
        title="SproutScout Garden Planner"
        src="/garden-planner.html"
        allow="clipboard-write"
      />
      <style>{`
        html, body, #__next { height: 100%; }
        .seasonbed-frame {
          width: 100%;
          height: 100vh;
          overflow: hidden;
          background: #0e1310;
        }
        .seasonbed-frame iframe {
          width: 100%;
          height: 100%;
          border: 0;
        }
      `}</style>
    </main>
  );
}
