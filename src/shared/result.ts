export type Result<T, E> =
    | { readonly ok: true; readonly value: T }
    | { readonly ok: false; readonly error: E };

export function ok<T>(value: T): Result<T, never> {
    return {
        ok: true,
        value,
    };
}

export function err<E>(error: E): Result<never, E> {
    return {
        ok: false,
        error,
    };
}

export function andThen<T, U, E>(result: Result<T, E>, next: (value: T) => Result<U, E>): Result<U, E> {
    return result.ok ? next(result.value) : result;
}

export function attempt<T>(run: () => T): Promise<Result<Awaited<T>, unknown>> {
    return Promise.try(run).then(
        (value) => ok(value),
        (error: unknown) => err(error),
    );
}