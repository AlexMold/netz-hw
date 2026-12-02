// Subscriber scope (D003 extended): both ids required by type AND guarded
// at runtime — no scope-less data access path exists.
export interface SubscriberScope {
  merchantId: string;
  subscriberId: string;
}

export function assertSubscriberScope(scope: SubscriberScope): SubscriberScope {
  const merchantId =
    scope != null &&
    Object.hasOwn(scope, "merchantId") &&
    typeof scope.merchantId === "string"
      ? scope.merchantId.trim()
      : "";
  const subscriberId =
    scope != null &&
    Object.hasOwn(scope, "subscriberId") &&
    typeof scope.subscriberId === "string"
      ? scope.subscriberId.trim()
      : "";
  if (!merchantId || !subscriberId) {
    throw new Error("repository call requires merchantId AND subscriberId scope");
  }
  return { merchantId, subscriberId };
}
