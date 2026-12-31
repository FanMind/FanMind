# Neue Zahlungen freischalten

Stand: 31. Dezember 2026

```dotenv
FANMIND_BILLING_OPEN=true
```

Nur der exakte Wert `true` öffnet neue Zahlungen. Fehlt der Wert oder steht dort
etwas anderes, sind sie geschlossen. Mit `FANMIND_RUNTIME_ENVIRONMENT=staging`
bleiben Testzahlungen offen.

## Geschlossen

- `createStripeCheckoutSession()` antwortet mit `billing_closed`, bevor der
  Stripe-Client geladen wird. Das gilt auch für den Admin-Test-Checkout.
- `/api/billing/checkout` antwortet mit `403` und `billing_closed`.
- `/billing/checkout` führt zurück zu `/billing/start`.
- Die Oberfläche nennt die kostenlose Testphase und zeigt keinen Zahlungsknopf.

Unverändert bleiben Webhook, Kündigung, Rechnungen und laufende Abos. Ein vorher
geöffneter Stripe-Zahlungslink wird nicht geschlossen.

## Abgrenzung

`FANMIND_STRIPE_BILLING_WRITE_FREEZE` ist nur für kurze Wartungsfenster gedacht und
hat Vorrang. Der Schalter gibt niemandem Zugang: Kostenlose Zugänge vergibt der
Platform-Admin unter `/admin/billing?tab=customers`. Der Schalter allein öffnet auch
nicht die Pakete 99, 199 und 312; deren eigene Sperren gelten weiter.

Das Öffnen in Production braucht eine eigene Freigabe.
