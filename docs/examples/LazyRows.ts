import { UiSchema } from "@effect/ui"
import { kit, Table, TableBody, TableCell, TableRow } from "@mapletechlabs/tessera/kit"
import { Schema } from "effect"

const Service = Schema.Struct({ id: Schema.String, name: Schema.String, latency: Schema.Finite })
type Service = typeof Service.Type
const Services = Schema.Array(Service)

const Msg = UiSchema.TaggedEnum({
  Select: { id: Schema.String },
  Rename: { id: Schema.String, name: Schema.String },
  Refetched: { services: Services },
})

// Declared once, outside the view. It reads nothing except its arguments.
const serviceRow = (_h: unknown, service: Service, selected: boolean) =>
  TableRow({
    key: service.id,
    selected,
    interactive: true,
    children: [
      TableCell({ text: service.name, selected }, { press: () => Msg.Select({ id: service.id }) }),
      TableCell({ text: `${service.latency}ms`, numeric: true, align: "end" }),
    ],
  })

const same = Schema.toEquivalence(Service)

// A refetch makes a new object for every row. Keep the old one where nothing changed.
export const keepUnchanged = (before: typeof Services.Type, after: typeof Services.Type) => {
  const old = new Map(before.map((service) => [service.id, service]))
  return after.map((service) => {
    const kept = old.get(service.id)
    return kept && same(kept, service) ? kept : service
  })
}

export const ServiceTable = kit.screen({
  name: "ServiceTable",
  props: Schema.Struct({ services: Services }),
  model: Schema.Struct({ services: Services, selected: Schema.String }),
  message: Msg,
}).make({
  init: ({ props }) => ({ services: props.services, selected: "" }),
  update: {
    Select: ($, { id }) => $.evolve({ selected: id }),
    // Only the renamed service becomes a new object.
    Rename: ($, { id, name }) =>
      $.evolve({
        services: $.model.services.map((service) => (service.id === id ? { ...service, name } : service)),
      }),
    Refetched: ($, { services }) => $.evolve({ services: keepUnchanged($.model.services, services) }),
  },
  view: (h, m) =>
    Table({
      label: "Services",
      children: TableBody({
        children: m.services.map((service) => h.lazy(serviceRow, service, service.id === m.selected)),
      }),
    }),
})
