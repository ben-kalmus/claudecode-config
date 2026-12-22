---
name: design-by-subtraction
description: "Use before modularizing duplicated call sites, adding a wrapper over interchangeable items, or moving a cache or policy between layers. Contains a worked Go case study: the problem, a wrong abstraction, and the final design."
---

# Design by subtraction

Use this when a refactor is about to remove duplication across call sites. The goal is to subtract concerns until each layer owns one, and to design for what the caller should see, not for what the duplicates share.

The worked example is Go. The method is language-neutral.

## Recognition: you are in Act 1

You are looking at the problem when you see:

- The same loop over providers at several call sites, each building one closure per provider.
- A dispatcher API that takes `...func(ctx) (T, error)`.
- A cache, a timeout, or a policy copied next to the dispatch at every site.
- The same failure log in every copy.
- Adding or removing a provider edits every site.

## Act 1: the problem

```go
fetchFns := make([]fetch.Fetcher[[]types.MetadataResult], 0, len(e.fetchers))
for _, fetcher := range e.fetchers {
	hit := providerHit(job.MetadataHits, fetcher.Name())
	fetchFns = append(fetchFns, func(ctx context.Context) ([]types.MetadataResult, error) {
		res, err := fetcher.FetchArtist(ctx, query, hit)
		if err != nil {
			slog.Log(ctx, smeta.FailureLevel(err), "enrich: fetcher failed", "fetcher", fetcher.Name(), "err", err)
			return nil, err
		}
		return []types.MetadataResult{res}, nil
	})
}
hits, err := cachedFetchAll(ctx, e.cache, cacheKey, fetchFns...)
```

Six copies in the original: three in the enrich stage, one in metadata search, one in lyrics, one in cover art, and one in the download router. The cache, the dispatch, and the per-provider log travel together. Adding a provider edits every site.

## Act 2: the wrong abstraction

```go
type PerItem[P, R any] func(ctx context.Context, p P) (R, error)

func WaitAll[P interface{ Name() string }, R any](ctx context.Context, providers []P, call PerItem[P, R]) ([]R, error)

type searchRouter struct {
	providers []interfaces.MetadataSearcher
	cache     *metacache.Cache[[]types.MetadataResult]
}

func (r searchRouter) SearchTrack(ctx context.Context, q types.Query) ([]types.MetadataResult, error) {
	return r.cache.GetOrFetch(ctx, key(q), func(ctx context.Context) ([]types.MetadataResult, error) {
		return fetch.WaitAllConcat(ctx, r.providers, func(ctx context.Context, p interfaces.MetadataSearcher) ([]types.MetadataResult, error) {
			return p.SearchTrack(ctx, q)
		})
	})
}
```

Each role gets its own router. `fetchRouter`, `coverRouter`, and `lyricsRouter` copy the same cache and dispatch.

Why it fails, as four tests:

1. What does the stage see? It sees a router type per role and still supplies the per-provider input through a closure.
2. Can I delete the cache? No. The cache is a field of the router.
3. Does the call site still name providers? Yes, through `PerItem`.
4. How many dispatchers exist? One per role, each with the same cache and dispatch logic.

The wrong abstraction moves the loop. It does not delete it.

## Act 3: the final

```go
type Provider[P, T any] interface {
	Name() string
	Fetch(ctx context.Context, p P) (T, error)
}

type Router[P, T any] struct {
	providers []Provider[P, T]
	mode      Mode
	sf        singleflight.Group
}

func (r *Router[P, T]) Fetch(ctx context.Context, p P, sfKey string) ([]T, error)
```

One router type. Providers are objects with `Fetch(ctx, P)`. The slice return means the stage always handles a set of results. `First` just returns at most one.

```go
func (r *Router[P, T]) fanOut(ctx context.Context, p P) iter.Seq2[T, error] {
	return func(yield func(T, error) bool) {
		ctx, cancel := context.WithCancel(ctx)
		// cancel stops providers still in flight when the consumer breaks out.
		defer cancel()

		outcomes := make(chan fetchResult[T], len(r.providers))
		var wg sync.WaitGroup
		for provider := range slices.Values(r.providers) {
			wg.Go(func() {
				v, err := provider.Fetch(ctx, p)
				logProviderFailure(ctx, provider.Name(), err)
				outcomes <- fetchResult[T]{val: v, err: err}
			})
		}
		go func() {
			wg.Wait()
			close(outcomes)
		}()

		for outcome := range outcomes {
			if !yield(outcome.val, outcome.err) {
				return
			}
		}
	}
}
```

The stage owns the cache:

```go
hits, err := s.cache.GetOrFetch(ctx, key, func(ctx context.Context) ([]types.MetadataResult, error) {
	batches, err := s.searchTrack.Fetch(ctx, q, "")
	if err != nil {
		return nil, err
	}
	return slices.Concat(batches...), nil
})
```

A stage without a cache uses the router directly:

```go
batches, err := r.search.Fetch(ctx, q, types.RecordingKey(q.ArtistKey, q.TitleKey, q.VariantType, q.VariantLabels))
if err != nil {
	return nil, err
}
return slices.Concat(batches...), nil
```

What changed:

- One router type, not one per role.
- Providers are objects with `Fetch(ctx, P)`, not closures passed per call.
- The cache stays at the stage, so the router works without one.
- The singleflight key is a call argument, because only the caller knows the request identity.
- `iter.Seq2` inside the fan-out turns the mode into a consumer decision. `All` drains the stream. `First` breaks and cancels the rest.

## Method

- Assign each concern to one layer before writing code. Provider selection at wiring. Dispatch in the router. Cache and business logic at the stage.
- Test a boundary by removing the concern. Ask "can I use the router without a cache?". If the answer is no, the boundary is wrong.
- Show the smallest diff per iteration. Prose names the concept. Code decides it.
- Judge the next case, not the current diff. A new caller, a different policy, a changed deployment.
- Keep concept names stable across the work. A name that changes between turns loses the thread.

## Next-time checklist

- Start from a working precedent in the codebase.
- One router type, not one per role.
- Providers are objects with `Fetch(ctx, P)`, not closures passed per call.
- Cache at the stage, never in the router.
- Singleflight key at the call, never in the constructor.
- Mode is one field with one branch.
- The result stream is an iterator. The consumer decides how much to take.
- Delete the old path. Do not leave both.

## Language note

The example is Go. The method is language-neutral. In languages with overloading or generic methods, the adapter bridge between a client and the generic `Fetch` interface may not be needed.
