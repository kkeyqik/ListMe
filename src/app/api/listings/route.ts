import { NextRequest, NextResponse, after } from 'next/server';
import { getAuthenticatedUserId } from '@/lib/server-auth';
import { prisma } from '@/lib/prisma';
import { Prisma, ListingStatus, ListingFor, PropertyType, Furnishing, Possession, Ownership, Parking, UserStatus } from '@prisma/client';
import { logUserActivity } from '@/lib/activity-logger';
import { rateLimit, getRateLimitHeaders } from '@/lib/rate-limiter';
import { isUuid } from '@/lib/ids';
import { hasAdminAccess } from '@/lib/admin-permissions';
import { listingCityWhere } from '@/lib/city-aliases';
import { validateListingInput, toListingEnum, cleanKeyHighlights } from '@/lib/listing-input';
import { hasVerifiedMfaCookie, mfaRequiredResponse } from '@/lib/admin-mfa';
import { postedByToAccountTypes } from '@/lib/account-type';
import { refreshListingFlags } from '@/lib/listing-quality';
import { approxPoint, isValidIndiaPoint, fillMissingListingCoords, cityFallbackPoint } from '@/lib/approx-location';

// Map view returns pins for many results at once (approximate coordinates only).
const MAP_MAX_POINTS = 500;

const ADMIN_MAX_LIMIT = 1000;
// Listing creation is a moderation workload: cap bursts per account.
const CREATE_LIMIT = 10;
const CREATE_WINDOW_MS = 60 * 60 * 1000;

function asEnum<T extends Record<string, string>>(enumObj: T, value: string | null | undefined): T[keyof T] | undefined {
  if (!value) return undefined;
  const upper = value.toUpperCase();
  return (Object.values(enumObj) as string[]).includes(upper) ? (upper as T[keyof T]) : undefined;
}

const COMMERCIAL_TYPES: PropertyType[] = [
  PropertyType.OFFICE,
  PropertyType.SHOP,
  PropertyType.WAREHOUSE,
  PropertyType.COMMERCIAL_LAND,
];

// 1. GET - Fetch / Search Listings
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);

    const ownerOnly = searchParams.get('owner') === 'true';
    const adminOnly = searchParams.get('admin') === 'true';

    // Pagination. Admins get a bigger page so the CSV export is not cut at 100 rows.
    const maxLimit = adminOnly ? ADMIN_MAX_LIMIT : 100;
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
    const limit = Math.min(maxLimit, Math.max(1, parseInt(searchParams.get('limit') || '12', 10) || 12));
    const skip = (page - 1) * limit;

    // Filters
    const type = searchParams.get('type'); // sale | rent | commercial
    const propertyType = searchParams.get('property_type');
    const city = searchParams.get('city');
    const locality = searchParams.get('locality');
    const pinCode = searchParams.get('pincode');
    const minPrice = searchParams.get('min_price');
    const maxPrice = searchParams.get('max_price');
    const bhk = searchParams.get('bhk');
    const furnishing = searchParams.get('furnishing');
    const query = searchParams.get('query');
    const propertyTypes = searchParams.get('property_types');
    const possessionParam = searchParams.get('possession');
    const postedBy = searchParams.get('posted_by')?.toLowerCase();
    const minAreaParam = searchParams.get('min_area');
    const maxAreaParam = searchParams.get('max_area');
    // Background fetches (e.g. the home page's featured strip) aren't user searches
    const source = searchParams.get('source');

    // Sort & Date parameters
    const sort = searchParams.get('sort') || 'newest';
    const startDate = searchParams.get('startDate') || searchParams.get('start_date');
    const endDate = searchParams.get('endDate') || searchParams.get('end_date');

    // Build Prisma query condition block
    const where: any = {};

    if (ownerOnly) {
      const userId = await getAuthenticatedUserId();
    if (!userId) {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }
      where.ownerId = userId;
      
      // Optional status filter in owner mode
      const statusFilter = asEnum(ListingStatus, searchParams.get('status'));
      if (statusFilter) {
        where.status = statusFilter;
      }
    } else {
      if (adminOnly) {
        const userId = await getAuthenticatedUserId();
    if (!userId) {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }

        const userProfile = await prisma.profile.findUnique({
          where: { id: userId },
        });

        // Module permission, not just the role (same rule as the /admin/listings page).
        if (!hasAdminAccess(userProfile, 'listings')) {
          return NextResponse.json({ message: 'Forbidden' }, { status: 403 });
        }
        if (!(await hasVerifiedMfaCookie(userId))) {
          return mfaRequiredResponse();
        }

        const statusFilter = asEnum(ListingStatus, searchParams.get('status'));
        if (statusFilter) {
          where.status = statusFilter;
        }
      } else {
        // By default, public search only shows ACTIVE listings, and never those
        // of suspended or banned owners.
        where.status = ListingStatus.ACTIVE;
        where.owner = { status: UserStatus.ACTIVE };
      }
    }

    // Filter by listing_for parameter (sale | rent)
    const listingForParam = searchParams.get('listing_for') || searchParams.get('listingFor');
    if (listingForParam && listingForParam !== 'ALL') {
      if (listingForParam.toLowerCase() === 'sale') {
        where.listingFor = ListingFor.SALE;
      } else if (listingForParam.toLowerCase() === 'rent') {
        where.listingFor = ListingFor.RENT;
      }
    }

    // Filter by transaction type
    if (type) {
      if (type === 'sale') {
        where.listingFor = ListingFor.SALE;
      } else if (type === 'rent') {
        where.listingFor = ListingFor.RENT;
      } else if (type === 'project') {
        // "Projects" = properties for sale that are new / under construction,
        // unless the user explicitly asked to include ready-to-move ones.
        where.listingFor = ListingFor.SALE;
        const statuses = (searchParams.get('project_statuses') || '')
          .split(',')
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean);
        const wantsReady = statuses.some((s) => s.startsWith('ready'));
        const wantsUnderConstruction = statuses.length === 0
          || statuses.some((s) => s.includes('construction') || s.includes('launch'));
        if (wantsUnderConstruction && !wantsReady) {
          where.possession = Possession.UNDER_CONSTRUCTION;
        } else if (wantsReady && !wantsUnderConstruction) {
          where.possession = Possession.READY;
        }
        const projectClass = searchParams.get('project_class');
        if (projectClass === 'commercial') {
          where.propertyType = { in: COMMERCIAL_TYPES };
        } else if (projectClass === 'residential') {
          where.propertyType = { notIn: COMMERCIAL_TYPES };
        }
      } else if (type === 'commercial') {
        where.propertyType = { in: COMMERCIAL_TYPES };
        const commercialTrade = searchParams.get('commercial_trade');
        if (commercialTrade === 'lease' || commercialTrade === 'rent') {
          where.listingFor = ListingFor.RENT;
        } else if (commercialTrade === 'buy' || commercialTrade === 'sale' || commercialTrade === 'invest') {
          where.listingFor = ListingFor.SALE;
        }
      }
    }

    // Filter by specific property type, or a comma-separated list (property_types=HOUSE,VILLA)
    const propertyTypeFilter = asEnum(PropertyType, propertyType);
    const propertyTypesFilter = (propertyTypes || '')
      .split(',')
      .map((t) => asEnum(PropertyType, t.trim()))
      .filter((t): t is PropertyType => !!t);
    if (propertyTypeFilter) {
      where.propertyType = propertyTypeFilter;
    } else if (propertyTypesFilter.length > 0) {
      where.propertyType = { in: propertyTypesFilter };
    }

    // Construction / possession status (ready | under_construction)
    const possessionFilter = asEnum(Possession, possessionParam);
    if (possessionFilter) {
      where.possession = possessionFilter;
    }

    // Posted by: owner / agent (dealer) / builder account types
    const postedByTypes = postedByToAccountTypes(postedBy);
    if (postedByTypes) {
      where.AND = [...(where.AND || []), { owner: { accountType: { in: postedByTypes } } }];
    }

    // Area range (sq ft): matches carpet area, or plot area for land
    const minArea = minAreaParam ? parseFloat(minAreaParam) : NaN;
    const maxArea = maxAreaParam ? parseFloat(maxAreaParam) : NaN;
    if (Number.isFinite(minArea) || Number.isFinite(maxArea)) {
      const range: { gte?: number; lte?: number } = {};
      if (Number.isFinite(minArea)) range.gte = minArea;
      if (Number.isFinite(maxArea)) range.lte = maxArea;
      where.AND = [
        ...(where.AND || []),
        { OR: [{ carpetArea: range }, { carpetArea: null, plotArea: range }] },
      ];
    }

    if (city && city.trim()) {
      // "Delhi NCR" also covers Noida, Gurgaon, Ghaziabad, ...; Bangalore matches Bengaluru.
      where.AND = [...(where.AND || []), listingCityWhere(city)];
    }
    if (locality && locality.trim()) {
      // Case-insensitive, partial match on locality or sub-locality. Also ignore
      // spaces and punctuation so "Indiranagar" finds "Indira Nagar" (and vice versa).
      const term = locality.trim().slice(0, 150);
      const compact = term.toLowerCase().replace(/[^a-z0-9]/g, '');
      const localityConditions: Prisma.ListingWhereInput[] = [
        { locality: { contains: term, mode: 'insensitive' } },
        { subLocality: { contains: term, mode: 'insensitive' } },
      ];
      if (compact.length >= 3) {
        try {
          // `compact` only holds [a-z0-9], so it cannot inject LIKE wildcards.
          // Matches both ways: "Indira Nagar" finds "Indiranagar 2nd Stage", and
          // a picked "Indiranagar 2nd Stage" / "Baner Gaon" still finds a listing saved as
          // "Indiranagar" / "Baner" (stored names of 4+ letters only, to avoid noise).
          const pattern = `%${compact}%`;
          const rows = await prisma.$queryRaw<{ id: string }[]>`
            SELECT id::text AS id FROM (
              SELECT id,
                     regexp_replace(lower(locality), '[^a-z0-9]', '', 'g') AS loc,
                     regexp_replace(lower(coalesce(sub_locality, '')), '[^a-z0-9]', '', 'g') AS sub
              FROM listings
            ) l
            WHERE l.loc LIKE ${pattern}
               OR l.sub LIKE ${pattern}
               OR (length(l.loc) >= 4 AND l.loc !~ '[0-9]$' AND strpos(${compact}, l.loc) > 0)
            LIMIT 2000`;
          if (rows.length > 0) localityConditions.push({ id: { in: rows.map((r) => r.id) } });
        } catch (err) {
          console.error('[listings] Normalised locality match failed:', err);
        }
      }
      where.AND = [...(where.AND || []), { OR: localityConditions }];
    }
    if (pinCode) {
      where.pinCode = pinCode;
    }

    // Date range filter
    if (startDate || endDate) {
      const dateFilter: any = {};
      if (startDate) {
        const start = new Date(startDate);
        if (!isNaN(start.getTime())) {
          dateFilter.gte = start;
        }
      }
      if (endDate) {
        const end = new Date(endDate);
        if (!isNaN(end.getTime())) {
          end.setHours(23, 59, 59, 999);
          dateFilter.lte = end;
        }
      }
      if (Object.keys(dateFilter).length > 0) {
        where.createdAt = dateFilter;
      }
    }

    // Amenities: every selected amenity must be present (amenities=id1,id2)
    const amenityIds = (searchParams.get('amenities') || '')
      .split(',')
      .map((a) => a.trim())
      .filter((a) => isUuid(a))
      .slice(0, 20);
    if (amenityIds.length > 0) {
      where.AND = [
        ...(where.AND || []),
        ...amenityIds.map((amenityId) => ({ amenities: { some: { amenityId } } })),
      ];
    }

    // Map area (bbox=south,west,north,east): public search inside the visible map
    const bboxParts = (searchParams.get('bbox') || '').split(',').map((v) => parseFloat(v));
    if (bboxParts.length === 4 && bboxParts.every((v) => Number.isFinite(v))) {
      const [south, west, north, east] = bboxParts;
      if (south < north && west < east) {
        where.latitude = { gte: south, lte: north };
        where.longitude = { gte: west, lte: east };
      }
    }

    // Pricing filters
    if (minPrice || maxPrice) {
      where.askingPrice = {};
      const min = minPrice ? parseFloat(minPrice) : NaN;
      const max = maxPrice ? parseFloat(maxPrice) : NaN;
      if (Number.isFinite(min)) {
        where.askingPrice.gte = min;
      }
      if (Number.isFinite(max)) {
        where.askingPrice.lte = max;
      }
    }

    // Configuration / BHK
    if (bhk) {
      const bhkVal = parseInt(bhk, 10);
      if (bhkVal >= 5) {
        where.bedrooms = { gte: 5 };
      } else if (Number.isFinite(bhkVal)) {
        where.bedrooms = bhkVal;
      }
    }

    // Furnishing status
    const furnishingFilter = asEnum(Furnishing, furnishing);
    if (furnishingFilter) {
      where.furnishing = furnishingFilter;
    }

    // Text search query (across title, description, city, locality)
    if (query && adminOnly && isUuid(query.trim())) {
      // Admins can paste a listing id into the search box.
      where.id = query.trim();
    } else if (query) {
      const cleanTerms = query
        .trim()
        .split(/\s+/)
        .map((t) => t.trim())
        .filter((t) => t.length > 0 && !['in', 'at', 'near', 'and', 'the', 'for', 'of'].includes(t.toLowerCase()));

      const termsToSearch = cleanTerms.length > 0 ? cleanTerms : [query.trim()];

      where.AND = [
        ...(where.AND || []),
        ...termsToSearch.map((term) => ({
          OR: [
            { title: { contains: term, mode: 'insensitive' } },
            { description: { contains: term, mode: 'insensitive' } },
            { city: { contains: term, mode: 'insensitive' } },
            { locality: { contains: term, mode: 'insensitive' } },
            // Admins can also find a listing by its owner's name, email or phone.
            ...(adminOnly
              ? [
                  { owner: { name: { contains: term, mode: 'insensitive' } } },
                  { owner: { email: { contains: term, mode: 'insensitive' } } },
                  { owner: { phone: { contains: term } } },
                ]
              : []),
          ],
        })),
      ];
    }

    // Log the search activity if filters are used
    // Owner/admin dashboards and background fetches are not searches.
    // Filled in once the count query below has run (the after() callback runs later).
    let searchResultCount: number | null = null;
    const hasFilters = !!(type || propertyType || propertyTypes || city || locality || pinCode || minPrice || maxPrice || bhk || furnishing || query || possessionParam || amenityIds.length > 0);
    if (hasFilters && !ownerOnly && !adminOnly && !source) {
      // Log after the response is sent so search results aren't delayed.
      after(async () => {
        let loggedInUserId: string | undefined;
        try {
          loggedInUserId = (await getAuthenticatedUserId()) || undefined;
        } catch {
          // Ignore errors extracting user details for public search logging
        }

        await logUserActivity({
          userId: loggedInUserId,
          action: 'SEARCH',
          request,
          metadata: {
            type,
            propertyType,
            propertyTypes,
            city,
            locality,
            pinCode,
            minPrice,
            maxPrice,
            bhk,
            furnishing,
            possession: possessionParam,
            query,
            resultCount: searchResultCount,
          },
        });
      });
    }

    // Sort order definition
    let orderBy: any = { createdAt: 'desc' }; // default
    const sortNorm = (sort || '').toLowerCase();
    if (sortNorm === 'newest' || sortNorm === 'latest') {
      orderBy = { createdAt: 'desc' };
    } else if (sortNorm === 'oldest') {
      orderBy = { createdAt: 'asc' };
    } else if (sortNorm === 'price_asc') {
      orderBy = { askingPrice: 'asc' };
    } else if (sortNorm === 'price_desc') {
      orderBy = { askingPrice: 'desc' };
    } else if (sortNorm === 'area_desc') {
      // Listings without an area go last instead of first (Postgres DESC = NULLS FIRST)
      orderBy = [{ carpetArea: { sort: 'desc', nulls: 'last' } }, { plotArea: { sort: 'desc', nulls: 'last' } }];
    }

    // Map view: one pin per listing with a saved location, rounded to ~1 km so
    // the exact address stays private (same rule as the property page map).
    if (searchParams.get('view') === 'map' && !ownerOnly && !adminOnly) {
      const mapWhere = { ...where, latitude: where.latitude ?? { not: null }, longitude: where.longitude ?? { not: null } };
      // Listings without a pin get their locality's centre in the background, a
      // few per request (random slice so ones that can't be located don't block
      // the rest), so the map fills in without slowing this response.
      const unlocatedWhere: Prisma.ListingWhereInput = { AND: [where, { OR: [{ latitude: null }, { longitude: null }] }] };
      const unlocatedCount = await prisma.listing.count({ where: unlocatedWhere });
      if (unlocatedCount > 0) {
        const batch = await prisma.listing.findMany({
          where: unlocatedWhere,
          select: { id: true },
          orderBy: { id: 'asc' },
          skip: Math.floor(Math.random() * Math.max(0, unlocatedCount - 10)),
          take: 10,
        });
        after(async () => {
          try {
            await fillMissingListingCoords(batch.map((r) => r.id));
          } catch (err) {
            console.error('[listings] map backfill failed:', err instanceof Error ? err.message : err);
          }
        });
      }
      const [rows, total, mapped] = await Promise.all([
        prisma.listing.findMany({
          where: mapWhere,
          orderBy,
          take: MAP_MAX_POINTS,
          select: {
            id: true, title: true, listingFor: true, askingPrice: true, locality: true, city: true,
            bedrooms: true, latitude: true, longitude: true,
          },
        }),
        prisma.listing.count({ where }),
        prisma.listing.count({ where: mapWhere }),
      ]);
      type MapRow = (typeof rows)[number];
      const toPoint = (r: MapRow, p: { lat: number; lng: number }, approx: 'area' | 'city') => ({
        id: r.id, title: r.title, listingFor: r.listingFor, askingPrice: r.askingPrice.toString(),
        locality: r.locality, city: r.city, bedrooms: r.bedrooms, lat: p.lat, lng: p.lng, approx,
      });
      const points = rows
        .filter((r) => isValidIndiaPoint(r.latitude, r.longitude))
        .map((r) => toPoint(r, approxPoint(r.latitude as number, r.longitude as number), 'area'));

      // Not located yet (and no map area chosen): show them near their city centre.
      if (unlocatedCount > 0 && rows.length < MAP_MAX_POINTS) {
        const pending = await prisma.listing.findMany({
          where: unlocatedWhere,
          orderBy,
          take: MAP_MAX_POINTS - rows.length,
          select: {
            id: true, title: true, listingFor: true, askingPrice: true, locality: true, city: true,
            bedrooms: true, latitude: true, longitude: true,
          },
        });
        for (const r of pending) {
          const p = cityFallbackPoint(r.city, r.id);
          if (p) points.push(toPoint(r, p, 'city'));
        }
      }
      return NextResponse.json({ points, meta: { total, mapped: points.length, truncated: points.length >= MAP_MAX_POINTS, cityLevel: points.filter((p) => p.approx === 'city').length } });
    }

    // Execute queries in parallel
    const [listings, total] = await Promise.all([
      prisma.listing.findMany({
        where,
        orderBy,
        skip,
        take: limit,
        // The exact address and map pin are private until the seeker expresses
        // interest (see /api/listings/[id]); only owners and admins get them here.
        // Internal fields (owner id, moderation notes) are not public either.
        omit: ownerOnly || adminOnly
          ? undefined
          : { fullAddress: true, latitude: true, longitude: true, ownerId: true, rejectionReason: true, qualityFlags: true },
        include: {
          images: {
            orderBy: { displayOrder: 'asc' },
            take: adminOnly ? 20 : 1, // Full image count for admin cards, primary for public
          },
          ...(adminOnly
            ? { owner: { select: { id: true, name: true, email: true, phone: true, accountType: true, reraStatus: true, reraNumber: true } } }
            : ownerOnly
              ? {}
              : { owner: { select: { accountType: true } } }),
          ...(adminOnly ? { _count: { select: { reports: { where: { status: 'OPEN' } } } } } : {}),
        },
      }),
      prisma.listing.count({ where }),
    ]);
    searchResultCount = total;

    return NextResponse.json({
      listings,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error: any) {
    console.error('[listings GET] Error:', error);
    return NextResponse.json(
      { message: 'Internal server error' },
      { status: 500 }
    );
  }
}

// 2. POST - Create Listing (Protected Route)
export async function POST(request: NextRequest) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }

    // 1. Verify user profile, status, and phone verification
    const userProfile = await prisma.profile.findUnique({
      where: { id: userId },
      select: { phoneVerified: true, status: true, phone: true },
    });

    if (!userProfile) {
      return NextResponse.json({ message: 'User profile not found' }, { status: 404 });
    }

    if (userProfile.status === 'SUSPENDED' || userProfile.status === 'BANNED') {
      return NextResponse.json({ message: 'Your account has been suspended or banned' }, { status: 403 });
    }

    if (!userProfile.phoneVerified) {
      return NextResponse.json(
        { message: 'Your mobile phone number must be verified before posting a property listing' },
        { status: 403 }
      );
    }

    const createLimit = rateLimit(`listing-create:${userId}`, CREATE_LIMIT, CREATE_WINDOW_MS);
    if (!createLimit.allowed) {
      return NextResponse.json(
        { message: 'You have posted several listings in a short time. Please try again later.' },
        { status: 429, headers: getRateLimitHeaders(createLimit, CREATE_LIMIT) }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ message: 'Invalid request body' }, { status: 400 });
    }

    const validationError = validateListingInput(body, { requireCore: true });
    if (validationError) {
      return NextResponse.json({ message: validationError }, { status: 400 });
    }

    // Deconstruct and validate payload details
    const {
      listingFor,
      propertyType,
      title,
      description,
      keyHighlights,
      city,
      locality,
      subLocality,
      pinCode,
      fullAddress,
      landmark,
      latitude,
      longitude,
      bedrooms,
      bathrooms,
      balconies,
      carpetArea,
      builtUpArea,
      superBuiltUpArea,
      plotArea,
      askingPrice,
      pricePerSqft,
      maintenanceCharges,
      securityDeposit,
      priceNegotiable,
      furnishing,
      facing,
      floorNumber,
      totalFloors,
      possession,
      possessionDate,
      ageOfProperty,
      ownership,
      parking,
      parkingCount,
      waterSupply,
      powerBackup,
      reraNumber,
      amenities, // array of amenity IDs
    } = body;

    const amenityIds: string[] = Array.isArray(amenities) ? Array.from(new Set(amenities as string[])) : [];

    // Insert new listing inside database
    const newListing = await prisma.listing.create({
      data: {
        ownerId: userId,
        listingFor: toListingEnum(ListingFor, listingFor)!,
        propertyType: toListingEnum(PropertyType, propertyType)!,
        title: String(title).trim(),
        description: description || '',
        keyHighlights: cleanKeyHighlights(keyHighlights),
        city: String(city).trim(),
        locality: String(locality).trim(),
        subLocality,
        pinCode: String(pinCode).trim(),
        fullAddress,
        landmark,
        latitude: latitude ? parseFloat(latitude) : null,
        longitude: longitude ? parseFloat(longitude) : null,
        bedrooms: bedrooms ? parseInt(bedrooms, 10) : null,
        bathrooms: bathrooms ? parseInt(bathrooms, 10) : null,
        balconies: balconies ? parseInt(balconies, 10) : null,
        carpetArea: carpetArea ? parseFloat(carpetArea) : null,
        builtUpArea: builtUpArea ? parseFloat(builtUpArea) : null,
        superBuiltUpArea: superBuiltUpArea ? parseFloat(superBuiltUpArea) : null,
        plotArea: plotArea ? parseFloat(plotArea) : null,
        askingPrice: parseFloat(askingPrice),
        pricePerSqft: pricePerSqft ? parseFloat(pricePerSqft) : null,
        maintenanceCharges: maintenanceCharges ? parseFloat(maintenanceCharges) : null,
        securityDeposit: securityDeposit ? parseFloat(securityDeposit) : null,
        priceNegotiable: !!priceNegotiable,
        furnishing: toListingEnum(Furnishing, furnishing),
        facing,
        floorNumber: floorNumber ? parseInt(floorNumber, 10) : null,
        totalFloors: totalFloors ? parseInt(totalFloors, 10) : null,
        possession: toListingEnum(Possession, possession),
        possessionDate,
        ageOfProperty,
        ownership: toListingEnum(Ownership, ownership),
        parking: toListingEnum(Parking, parking),
        parkingCount: parkingCount ? parseInt(parkingCount, 10) : null,
        waterSupply,
        powerBackup,
        reraNumber,
        status: ListingStatus.PENDING_REVIEW, // goes to admin review queue
        
        // Connect amenities if provided
        amenities: amenityIds.length > 0 ? {
          create: amenityIds.map((amenityId) => ({
            amenity: { connect: { id: amenityId } }
          }))
        } : undefined
      },
    });

    // The listing exists now; a failed notification or log must not turn this into a 500
    // (the client would retry and create a duplicate listing).
    after(async () => {
      await refreshListingFlags(newListing.id);
      try {
        await fillMissingListingCoords([newListing.id]);
      } catch (err) {
        console.error('[listings] locating listing failed:', err instanceof Error ? err.message : err);
      }
      try {
        await prisma.notification.create({
          data: {
            userId: userId,
            title: 'Listing Submitted Successfully',
            message: `Your property listing "${newListing.title}" is processing and will be live within 24 hours.`,
            link: `/dashboard/listings/${newListing.id}`,
          }
        });
      } catch (err) {
        console.error('[listings POST] submit notification failed:', err);
      }

      await logUserActivity({
        userId,
        action: 'CREATE_LISTING',
        entityId: newListing.id,
        request,
        metadata: {
          title: newListing.title,
          propertyType: newListing.propertyType,
          listingFor: newListing.listingFor,
          city: newListing.city,
        },
      });
    });

    return NextResponse.json({
      message: 'Listing created successfully and sent for review',
      listing: newListing,
    });
  } catch (error: any) {
    // An amenity id that does not exist fails the nested connect.
    if (error instanceof Prisma.PrismaClientKnownRequestError && (error.code === 'P2025' || error.code === 'P2018')) {
      return NextResponse.json({ message: 'One or more selected amenities do not exist' }, { status: 400 });
    }
    console.error('[listings POST] Error:', error);
    return NextResponse.json(
      { message: 'Internal server error' },
      { status: 500 }
    );
  }
}
