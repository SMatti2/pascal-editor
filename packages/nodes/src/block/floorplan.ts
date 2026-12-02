import {
  type BlockNode,
  type BlockTopology,
  type FloorplanGeometry,
  type FloorplanPoint,
  type GeometryContext,
  getBlockFaceNormal,
  pointInPolygon2D,
  readFloorplanContext,
  unionPolygons,
} from '@pascal-app/core'
import { convexHull } from '../shared/convex-hull'

/**
 * The plan cut: a floor plan is the storey sliced 4 ft above the floor and
 * looked at from above. A block standing wholly ABOVE that line — fascia and
 * rake boards, a gable ornament, a dormer, a ceiling fan — is overhead trim a
 * drafted sheet leaves off (otherwise blocks modelled as roof trim filled the
 * roof footprint plus its overhang over every room). Level-local metres.
 */
export const PLAN_CUT_HEIGHT = 1.2

/** Cut by the plan in the live view: Pascal's wall fill and edge. */
const CUT_STYLE = { fill: '#374151', fillOpacity: 0.92, stroke: '#1f2937' } as const

/** Above the cut in the live plan: a dashed outline, no fill, as a drafted plan shows beams (dash as ceilings). */
export const OVERHEAD_STYLE = {
  fill: 'none',
  stroke: '#94a3b8',
  strokeWidth: 0.018,
  strokeDasharray: '0.15 0.1',
  vectorEffect: undefined, // dash and width in plan metres
} as const

const VERTICAL_FACE_MAX_NORMAL_Y = 1e-3

const planRingsByTopology = new WeakMap<BlockTopology, [number, number][][]>()

/**
 * The block's plan footprint: the union of every non-vertical face projected
 * onto the level, so L-shapes keep their notch, rings keep their opening and
 * separate parts stay apart. A topology with no such faces falls back to the
 * convex hull of its vertices. Cached per topology: selection and hover
 * rebuild the plan without re-running the union.
 */
function blockPlanRings(topology: BlockTopology): [number, number][][] {
  const cached = planRingsByTopology.get(topology)
  if (cached) return cached
  const vertexById = new Map(topology.vertices.map((vertex) => [vertex.id, vertex.position]))
  const projected: [number, number][][] = []
  for (const face of topology.faces) {
    const normal = getBlockFaceNormal(topology, face, vertexById)
    if (!normal || Math.abs(normal[1]) <= VERTICAL_FACE_MAX_NORMAL_Y) continue
    const ring = face.vertexIds.flatMap((id) => {
      const position = vertexById.get(id)
      return position ? [[position[0], position[2]] as [number, number]] : []
    })
    if (ring.length === face.vertexIds.length) projected.push(ring)
  }
  let rings = unionPolygons(projected)
  if (rings.length === 0) {
    const hull = convexHull(topology.vertices.map((v) => [v.position[0], v.position[2]]))
    rings = hull.length >= 3 ? [hull] : []
  }
  planRingsByTopology.set(topology, rings)
  return rings
}

/** A ring inside another is a hole (or an island in one): draw all rings as one evenodd path. */
function hasNestedRing(rings: [number, number][][]): boolean {
  return rings.some((ring, index) =>
    rings.some(
      (other, otherIndex) =>
        otherIndex !== index && pointInPolygon2D(ring[0]!, other, { includeBoundary: false }),
    ),
  )
}

function ringPath(rings: readonly (readonly FloorplanPoint[])[]): string {
  return rings.map((ring) => `M${ring.map(([x, y]) => `${x} ${y}`).join('L')}Z`).join('')
}

type PlacedBlock = Pick<BlockNode, 'position' | 'topology'>

/** World heights of the block's lowest and highest vertex; null when it has no vertices. */
function blockHeightSpan(node: PlacedBlock): { bottom: number; top: number } | null {
  const { vertices } = node.topology
  if (vertices.length === 0) return null
  let bottom = Number.POSITIVE_INFINITY
  let top = Number.NEGATIVE_INFINITY
  for (const vertex of vertices) {
    bottom = Math.min(bottom, vertex.position[1])
    top = Math.max(top, vertex.position[1])
  }
  return { bottom: node.position[1] + bottom, top: node.position[1] + top }
}

/** True when the block's lowest vertex stands above the plan cut. */
export function isOverheadBlock(node: PlacedBlock): boolean {
  const span = blockHeightSpan(node)
  return span !== null && span.bottom > PLAN_CUT_HEIGHT
}

/** True when the plan cut passes through the block: in plan it is wall, drawn as one. */
export function isCutBlock(node: PlacedBlock): boolean {
  const span = blockHeightSpan(node)
  return span !== null && span.bottom <= PLAN_CUT_HEIGHT && span.top > PLAN_CUT_HEIGHT
}

export function buildBlockFloorplan(
  node: BlockNode,
  ctx?: GeometryContext,
): FloorplanGeometry | null {
  const rings = blockPlanRings(node.topology)
  if (rings.length === 0) return null
  const selected = ctx?.viewState?.selected ?? false
  const drafting = ctx ? readFloorplanContext(ctx).drafting : false
  const overhead = isOverheadBlock(node)
  // Overhead trim is not on a drafted sheet at all.
  if (drafting && overhead) return null
  const style = {
    // on a sheet a floor-standing block is an outline in plan ink, like a wall
    fill: drafting ? 'none' : selected ? '#fed7aa' : '#cbd5e1',
    fillOpacity: drafting ? 1 : selected ? 0.55 : 0.72,
    stroke: drafting
      ? '#111827'
      : selected
        ? (ctx?.viewState?.palette?.selectedStroke ?? '#f97316')
        : '#475569',
    strokeWidth: selected ? 0.03 : 0.018,
    pointerEvents: 'all' as const,
    // beams, lintels and fascias over the live plan: dashed, so the floor below stays readable
    ...(overhead && !selected ? OVERHEAD_STYLE : {}),
    // cut by the plan: a wall, filled as Pascal fills walls
    ...(!drafting && !selected && isCutBlock(node) ? CUT_STYLE : {}),
  }
  return {
    kind: 'group',
    transform: { translate: [node.position[0], node.position[2]], rotate: -node.rotation },
    children: hasNestedRing(rings)
      ? [{ kind: 'path', d: ringPath(rings), fillRule: 'evenodd', ...style }]
      : rings.map((points) => ({ kind: 'polygon', points, ...style })),
  }
}
