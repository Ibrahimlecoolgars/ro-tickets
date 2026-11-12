import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json({
      service: 'RO TICKETS API',
      status: 'ok',
      database: 'ok',
      payments: process.env.WAVE_API_KEY ? 'configured' : 'not_configured',
    });
  } catch (error) {
    console.error('Health check database connection failed:', error);
    return NextResponse.json(
      {
        service: 'RO TICKETS API',
        status: 'unavailable',
        database: 'unavailable',
        payments: process.env.WAVE_API_KEY ? 'configured' : 'not_configured',
      },
      { status: 503 },
    );
  }
}
