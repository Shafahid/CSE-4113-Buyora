import styles from "./landing-pricing.module.css";

const plans = [
  {
    id: "free",
    name: "Free",
    price: "0",
    audience: "For first-time sellers",
    allowance: "3 lifetime simulations",
    features: [
      "7 standard buyer personas",
      "Basic trust and purchase intent analysis",
      "Post improvement suggestions",
      "Basic simulation visualization",
    ],
  },
  {
    id: "starter",
    name: "Starter",
    price: "199",
    audience: "For small Facebook sellers",
    allowance: "15 simulations/month",
    features: [
      "Full simulation reports",
      "Comment simulations",
      "Boost readiness analysis",
      "Saved report history",
    ],
  },
  {
    id: "growth",
    name: "Growth",
    price: "499",
    audience: "For active sellers and brands",
    allowance: "50 simulations/month",
    features: [
      "Everything in Starter",
      "Custom buyer personas",
      "Post variation comparison",
      "Advanced virality analysis",
      "Report export",
    ],
  },
  {
    id: "business",
    name: "Business",
    price: "1,499",
    audience: "For agencies and e-commerce teams",
    allowance: "150 simulations/month",
    features: [
      "Everything in Growth",
      "Multiple team members",
      "Multiple brand workspaces",
      "Branded reports",
      "Priority processing",
    ],
  },
] as const;

export function LandingPricing() {
  return (
    <section id="pricing" className={styles.section} aria-labelledby="pricing-title">
      <h2 id="pricing-title"> Our Pricing plans</h2>
      <div className={styles.plans}>
        {plans.map((plan) => (
          <article
            key={plan.id}
            className={styles.plan}
            data-plan={plan.id}
            aria-labelledby={`pricing-${plan.id}`}
          >
            {plan.id === "growth" && (
              <span className={styles.recommended}>Recommended</span>
            )}
            <div className={styles.planHeader}>
              <h3 id={`pricing-${plan.id}`}>{plan.name}</h3>
              <div className={styles.price}>
                <strong>৳{plan.price}</strong>
                {plan.id !== "free" && <span>/month</span>}
              </div>
            </div>
            <p className={styles.audience}>{plan.audience}</p>
            <p className={styles.allowance}>{plan.allowance}</p>
            <ul className={styles.features} role="list">
              {plan.features.map((feature) => (
                <li key={feature}>
                  <span className={styles.check} aria-hidden="true" />
                  {feature}
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </section>
  );
}
