import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { ListingStatus, PropertyType, UserStatus } from '@prisma/client';
import { listingCityWhere } from '@/lib/city-aliases';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const cityParam = (searchParams.get('city') || 'bangalore').slice(0, 100);

    // 1. Live counts, in one grouped query: only public (ACTIVE) listings of
    // active owners, with city aliases ("Delhi NCR" covers Noida, Gurgaon, ...).
    const grouped = await prisma.listing.groupBy({
      by: ['propertyType'],
      where: {
        ...listingCityWhere(cityParam),
        status: ListingStatus.ACTIVE,
        owner: { status: UserStatus.ACTIVE },
      },
      _count: { _all: true },
    });
    const countOf = (...types: PropertyType[]) =>
      grouped.filter((g) => types.includes(g.propertyType)).reduce((sum, g) => sum + g._count._all, 0);

    const apartmentsCount = countOf(PropertyType.APARTMENT);
    const builderFloorsCount = countOf(PropertyType.BUILDER_FLOOR);
    const plotsCount = countOf(PropertyType.PLOT);
    const villasCount = countOf(PropertyType.HOUSE, PropertyType.VILLA);
    const studiosCount = countOf(PropertyType.STUDIO);
    // There is no serviced-apartment type; the "serviced" card is fed by penthouses,
    // which is the premium category the card has always shown. Also returned as `penthouses`.
    const penthousesCount = countOf(PropertyType.PENTHOUSE);
    const farmhousesCount = countOf(PropertyType.FARM_HOUSE);

    // 2. Locality demand and price trends: there is no real search or price
    // data behind these yet, so return none rather than invented figures
    // (the home page hides the section when both are empty).
    const localitiesDemand: { name: string; percentage: number; type: string }[] = [];
    const priceTrends: { locality: string; rate: string; yoy: string; sparkline: number[] }[] = [];

    return NextResponse.json({
      city: cityParam,
      counts: {
        apartments: apartmentsCount,
        builderFloors: builderFloorsCount,
        plots: plotsCount,
        villas: villasCount,
        studios: studiosCount,
        serviced: penthousesCount,
        penthouses: penthousesCount,
        farmhouses: farmhousesCount,
      },
      localitiesDemand,
      priceTrends
    });
  } catch (error: any) {
    console.error('[cities/trends] Error:', error);
    return NextResponse.json(
      { message: 'Internal server error' },
      { status: 500 }
    );
  }
}
