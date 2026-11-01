import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

/** Public category list for create forms / browse filters. */
export async function GET() {
  const rows = await prisma.category.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      slug: true,
      sortOrder: true,
      parentId: true,
    },
  });
  return NextResponse.json({
    items: rows.map((c) => ({
      id: String(c.id),
      name: c.name,
      slug: c.slug,
      sortOrder: c.sortOrder,
      parentId: c.parentId != null ? String(c.parentId) : null,
    })),
  });
}
