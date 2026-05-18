import { describe, it, expect } from 'vitest'
import {
  findCompileDependencies,
  findAllDependenciesTypes,
  findAllDependencies,
  findPaths,
  findCompilePaths,
} from './force_utils.js'

// Helper to build adjacency list graph from edge descriptions
// e.g. buildGraph([['A', 'B', 'compile'], ['B', 'C', 'runtime']])
// => { A: [{id: 'B', type: 'compile'}], B: [{id: 'C', type: 'runtime'}] }
function buildGraph(edges) {
  const graph = {}
  for (const [from, to, type] of edges) {
    if (!graph[from]) graph[from] = []
    graph[from].push({ id: to, type })
  }
  return graph
}

describe('findCompileDependencies', () => {
  it('returns only the starting node when it has no dependencies', () => {
    const graph = {}
    const result = findCompileDependencies(graph, 'A')
    expect(result).toEqual({ A: true })
  })

  it('includes direct compile dependencies', () => {
    const graph = buildGraph([['A', 'B', 'compile']])
    const result = findCompileDependencies(graph, 'A')
    expect(result).toEqual({ A: true, B: true })
  })

  it('follows transitive compile dependencies', () => {
    const graph = buildGraph([
      ['A', 'B', 'compile'],
      ['B', 'C', 'compile'],
    ])
    const result = findCompileDependencies(graph, 'A')
    expect(result).toEqual({ A: true, B: true, C: true })
  })

  it('includes export dependencies but does not recurse into their children', () => {
    const graph = buildGraph([
      ['A', 'B', 'export'],
      ['B', 'C', 'compile'],
    ])
    const result = findCompileDependencies(graph, 'A')
    expect(result).toEqual({ A: true, B: true })
  })

  it('does not include direct runtime dependencies', () => {
    const graph = buildGraph([
      ['A', 'B', 'runtime'],
    ])
    const result = findCompileDependencies(graph, 'A')
    expect(result).toEqual({ A: true })
  })

  it('follows runtime dependencies transitively when inside a compile chain', () => {
    const graph = buildGraph([
      ['A', 'B', 'compile'],
      ['B', 'C', 'runtime'],
    ])
    const result = findCompileDependencies(graph, 'A')
    expect(result).toEqual({ A: true, B: true, C: true })
  })

  it('follows runtime deps of runtime deps inside a compile chain', () => {
    const graph = buildGraph([
      ['A', 'B', 'compile'],
      ['B', 'C', 'runtime'],
      ['C', 'D', 'runtime'],
    ])
    const result = findCompileDependencies(graph, 'A')
    expect(result).toEqual({ A: true, B: true, C: true, D: true })
  })

  it('handles cycles without infinite recursion', () => {
    const graph = buildGraph([
      ['A', 'B', 'compile'],
      ['B', 'A', 'compile'],
    ])
    const result = findCompileDependencies(graph, 'A')
    expect(result).toEqual({ A: true, B: true })
  })

  it('handles a diamond dependency graph', () => {
    const graph = buildGraph([
      ['A', 'B', 'compile'],
      ['A', 'C', 'compile'],
      ['B', 'D', 'compile'],
      ['C', 'D', 'compile'],
    ])
    const result = findCompileDependencies(graph, 'A')
    expect(result).toEqual({ A: true, B: true, C: true, D: true })
  })
})

describe('findAllDependenciesTypes', () => {
  it('returns only the starting node for a node with no deps', () => {
    const graph = {}
    const result = findAllDependenciesTypes(graph, 'A')
    expect(result).toEqual({ A: 'compile' })
  })

  it('marks direct compile deps as compile', () => {
    const graph = buildGraph([['A', 'B', 'compile']])
    const result = findAllDependenciesTypes(graph, 'A')
    expect(result.B).toBe('compile')
  })

  it('marks direct export deps as export', () => {
    const graph = buildGraph([['A', 'B', 'export']])
    const result = findAllDependenciesTypes(graph, 'A')
    expect(result.B).toBe('export')
  })

  it('marks direct runtime deps as runtime', () => {
    const graph = buildGraph([['A', 'B', 'runtime']])
    const result = findAllDependenciesTypes(graph, 'A')
    expect(result.B).toBe('runtime')
  })

  it('marks transitive deps of compile deps as compile', () => {
    const graph = buildGraph([
      ['A', 'B', 'compile'],
      ['B', 'C', 'runtime'],
    ])
    const result = findAllDependenciesTypes(graph, 'A')
    expect(result.B).toBe('compile')
    expect(result.C).toBe('compile')
  })

  it('marks transitive deps of runtime deps as runtime', () => {
    const graph = buildGraph([
      ['A', 'B', 'runtime'],
      ['B', 'C', 'compile'],
    ])
    const result = findAllDependenciesTypes(graph, 'A')
    expect(result.B).toBe('runtime')
    expect(result.C).toBe('runtime')
  })

  it('marks transitive deps of export deps as runtime', () => {
    const graph = buildGraph([
      ['A', 'B', 'export'],
      ['B', 'C', 'compile'],
    ])
    const result = findAllDependenciesTypes(graph, 'A')
    expect(result.B).toBe('export')
    expect(result.C).toBe('runtime')
  })

  it('prefers compile over other types when a node is reachable multiple ways', () => {
    const graph = buildGraph([
      ['A', 'B', 'compile'],
      ['A', 'C', 'runtime'],
      ['B', 'D', 'runtime'],
      ['C', 'D', 'compile'],
    ])
    const result = findAllDependenciesTypes(graph, 'A')
    expect(result.D).toBe('compile')
  })

  it('handles cycles', () => {
    const graph = buildGraph([
      ['A', 'B', 'compile'],
      ['B', 'A', 'compile'],
    ])
    const result = findAllDependenciesTypes(graph, 'A')
    expect(result).toEqual({ A: 'compile', B: 'compile' })
  })
})

describe('findAllDependencies', () => {
  it('returns only the starting node with depth 0 when no deps', () => {
    const graph = {}
    const result = findAllDependencies(graph, 'A')
    expect(result).toEqual({ A: 0 })
  })

  it('assigns increasing depth by BFS level', () => {
    const graph = buildGraph([
      ['A', 'B', 'compile'],
      ['B', 'C', 'compile'],
    ])
    const result = findAllDependencies(graph, 'A')
    expect(result).toEqual({ A: 0, B: 1, C: 2 })
  })

  it('assigns the shallowest depth in a diamond', () => {
    const graph = buildGraph([
      ['A', 'B', 'compile'],
      ['A', 'C', 'compile'],
      ['B', 'D', 'compile'],
      ['C', 'D', 'compile'],
    ])
    const result = findAllDependencies(graph, 'A')
    expect(result.D).toBe(2)
  })

  it('traverses regardless of dependency type', () => {
    const graph = buildGraph([
      ['A', 'B', 'runtime'],
      ['B', 'C', 'export'],
    ])
    const result = findAllDependencies(graph, 'A')
    expect(result).toEqual({ A: 0, B: 1, C: 2 })
  })

  it('handles cycles', () => {
    const graph = buildGraph([
      ['A', 'B', 'compile'],
      ['B', 'C', 'compile'],
      ['C', 'A', 'compile'],
    ])
    const result = findAllDependencies(graph, 'A')
    expect(result).toEqual({ A: 0, B: 1, C: 2 })
  })
})

describe('findPaths', () => {
  it('returns null when target is unreachable', () => {
    const graph = buildGraph([['A', 'B', 'compile']])
    const result = findPaths(graph, 'A', 'Z')
    expect(result).toBeNull()
  })

  it('finds a direct path', () => {
    const graph = buildGraph([['A', 'B', 'compile']])
    const result = findPaths(graph, 'A', 'B')
    expect(result).toEqual(['A', 'B'])
  })

  it('finds a multi-hop path', () => {
    const graph = buildGraph([
      ['A', 'B', 'compile'],
      ['B', 'C', 'compile'],
      ['C', 'D', 'compile'],
    ])
    const result = findPaths(graph, 'A', 'D')
    expect(result).toEqual(['A', 'B', 'C', 'D'])
  })

  it('finds the shortest path in a diamond', () => {
    const graph = buildGraph([
      ['A', 'B', 'compile'],
      ['A', 'C', 'compile'],
      ['B', 'D', 'compile'],
      ['C', 'D', 'compile'],
    ])
    const result = findPaths(graph, 'A', 'D')
    expect(result).toHaveLength(3)
    expect(result[0]).toBe('A')
    expect(result[result.length - 1]).toBe('D')
  })

  it('does not include undefined in the path', () => {
    const graph = buildGraph([['A', 'B', 'compile']])
    const result = findPaths(graph, 'A', 'B')
    expect(result).not.toContain(undefined)
  })

  it('follows all dependency types', () => {
    const graph = buildGraph([
      ['A', 'B', 'runtime'],
      ['B', 'C', 'export'],
    ])
    const result = findPaths(graph, 'A', 'C')
    expect(result).toEqual(['A', 'B', 'C'])
  })

  it('handles cycles without infinite loop', () => {
    const graph = buildGraph([
      ['A', 'B', 'compile'],
      ['B', 'C', 'compile'],
      ['C', 'A', 'compile'],
    ])
    const result = findPaths(graph, 'A', 'C')
    expect(result).toEqual(['A', 'B', 'C'])
  })
})

describe('findCompilePaths', () => {
  it('returns null when target is unreachable', () => {
    const graph = buildGraph([['A', 'B', 'compile']])
    const result = findCompilePaths(graph, 'A', 'Z')
    expect(result).toBeNull()
  })

  it('finds a path starting with a compile dep', () => {
    const graph = buildGraph([
      ['A', 'B', 'compile'],
      ['B', 'C', 'runtime'],
    ])
    const result = findCompilePaths(graph, 'A', 'C')
    expect(result).toEqual(['A', 'B', 'C'])
  })

  it('does not follow non-compile deps from the source', () => {
    const graph = buildGraph([
      ['A', 'B', 'runtime'],
      ['B', 'C', 'compile'],
    ])
    const result = findCompilePaths(graph, 'A', 'C')
    expect(result).toBeNull()
  })

  it('follows any dep type after the first hop', () => {
    const graph = buildGraph([
      ['A', 'B', 'compile'],
      ['B', 'C', 'export'],
      ['C', 'D', 'runtime'],
    ])
    const result = findCompilePaths(graph, 'A', 'D')
    expect(result).toEqual(['A', 'B', 'C', 'D'])
  })

  it('does not include undefined in the path', () => {
    const graph = buildGraph([
      ['A', 'B', 'compile'],
      ['B', 'C', 'compile'],
    ])
    const result = findCompilePaths(graph, 'A', 'C')
    expect(result).not.toContain(undefined)
  })

  it('skips export deps from the source', () => {
    const graph = buildGraph([
      ['A', 'B', 'export'],
    ])
    const result = findCompilePaths(graph, 'A', 'B')
    expect(result).toBeNull()
  })
})
