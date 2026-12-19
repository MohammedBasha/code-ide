export async function POST(request: Request) {
  const pistonUrl = process.env.PISTON_API_URL;
  if (!pistonUrl) {
    return Response.json(
      { message: "Piston is not configured. Set PISTON_API_URL on the server." },
      { status: 503 },
    );
  }

  try {
    const body = await request.text();
    const response = await fetch(pistonUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    });

    const data = await response.text();

    return new Response(data, {
      status: response.status,
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Piston API is unavailable";

    return Response.json({ message }, { status: 502 });
  }
}
