<template>
  <div class="data-table">
    <b-row v-if="showFilter" class="mb-2">
      <b-col cols="6">
        <b-input-group>
          <b-form-input v-model="filterKey" placeholder="Filter" />
          <b-input-group-text><i class="bi bi-search" /></b-input-group-text>
        </b-input-group>
      </b-col>
    </b-row>

    <b-table
      v-model:sort-by="sortBy"
      :items="values"
      :fields="fields"
      :filter="filterKey"
      :filter-function="matchesFilter"
      :sort-compare="compareValues"
      :per-page="paginated ? pageSize : 0"
      :current-page="page"
      bordered
      hover
      striped
    >
      <template v-for="column in columns" :key="column.name" #[`cell(${column.name})`]="data">
        <slot v-if="$slots[column.name]" :name="column.name" :value="data.item" />
        <EditableCell
          v-else-if="column.editable"
          :value="data.item[column.name]"
          @save="(newValue) => saveCell(data.item, column.name, newValue)"
        />
        <template v-else>{{ data.item[column.name] }}</template>
      </template>
    </b-table>

    <b-pagination
      v-if="paginated && rowCount > pageSize"
      v-model="page"
      :total-rows="rowCount"
      :per-page="pageSize"
      first-number
      last-number
    />
  </div>
</template>

<script>
import EditableCell from "@/components/EditableCell.vue";

// Replacement for vue2-bootstrap-table2 (Vue 2 only), keeping its interface so
// pages barely change: columns are { name, title, sortable?, editable?,
// cellstyle? }, a slot named after a column renders that column's cell with
// { value: row }, and editing a cell emits cellDataModified(original, new,
// column, row). Filtering, sorting, and paging match the old table: a
// case-insensitive "contains" over every column's raw value, a plain
// comparison of raw values, and 10 rows per page.
export default {
  components: { EditableCell },
  props: {
    columns: { type: Array, required: true },
    values: { type: Array, required: true },
    showFilter: { type: Boolean, default: true },
    sortable: { type: Boolean, default: true },
    paginated: { type: Boolean, default: false },
    pageSize: { type: Number, default: 10 },
    defaultOrderColumn: { type: String, default: null },
    // true = ascending, false = descending (same meaning as the old table)
    defaultOrderDirection: { type: Boolean, default: true },
    // Optional view to start from and follow: { filter, sortKey, sortDir
    // ("asc"/"desc"; sortKey null for no sort), page }. Changes made in the
    // table come back as update:state, so a page can keep the view (the items
    // list keeps it in its address).
    state: { type: Object, default: null },
  },
  emits: ["cellDataModified", "update:state"],
  data() {
    const sortBy = this.defaultOrderColumn
      ? [{ key: this.defaultOrderColumn, order: this.defaultOrderDirection ? "asc" : "desc" }]
      : [];
    return {
      filterKey: this.state?.filter ?? "",
      page: this.state?.page ?? 1,
      sortBy: this.state && this.state.sortKey !== undefined ? this.sortFromState(this.state) : sortBy,
    };
  },
  computed: {
    fields() {
      return this.columns.map((column) => ({
        key: column.name,
        label: column.title,
        sortable: this.sortable && column.sortable !== false,
        tdClass: column.cellstyle,
      }));
    },
    rowCount() {
      return this.filterKey ? this.values.filter((item) => this.matchesFilter(item, this.filterKey)).length : this.values.length;
    },
  },
  watch: {
    filterKey(value, old) {
      // A new filter starts on page 1 (not when the view was handed in).
      if (!this.applyingState && value !== old) {
        this.page = 1;
      }
      this.emitState();
    },
    page() {
      this.emitState();
    },
    sortBy: {
      handler() {
        this.emitState();
      },
      deep: true,
    },
    // A page past the last one (rows left the view) shows the last page.
    rowCount() {
      this.clampPage();
    },
    state: {
      handler(state) {
        if (!state) return;
        this.applyingState = true;
        if ((state.filter ?? "") !== this.filterKey) this.filterKey = state.filter ?? "";
        if ((state.page ?? 1) !== this.page) this.page = state.page ?? 1;
        const sortBy = this.sortFromState(state);
        if (JSON.stringify(sortBy) !== JSON.stringify(this.sortBy)) this.sortBy = sortBy;
        this.$nextTick(() => {
          this.applyingState = false;
        });
      },
      deep: true,
    },
  },
  methods: {
    sortFromState(state) {
      return state.sortKey ? [{ key: state.sortKey, order: state.sortDir === "asc" ? "asc" : "desc" }] : [];
    },
    currentState() {
      const sort = (this.sortBy || []).find((entry) => entry.order === "asc" || entry.order === "desc");
      return {
        filter: this.filterKey || "",
        sortKey: sort ? sort.key : null,
        sortDir: sort ? sort.order : "desc",
        page: this.page,
      };
    },
    emitState() {
      if (this.state) {
        this.$emit("update:state", this.currentState());
      }
    },
    clampPage() {
      if (!this.paginated) return;
      const last = Math.max(1, Math.ceil(this.rowCount / this.pageSize));
      if (this.page > last && this.values.length) {
        this.page = last;
      }
    },
    matchesFilter(item, filter) {
      const needle = String(filter ?? "").toLowerCase();
      if (!needle) {
        return true;
      }
      return this.columns.some((column) => String(item[column.name]).toLowerCase().includes(needle));
    },
    compareValues(a, b, key) {
      const x = a[key];
      const y = b[key];
      if (x === y) return 0;
      if (x === undefined || x === null) return 1;
      if (y === undefined || y === null) return -1;
      return x < y ? -1 : 1;
    },
    saveCell(row, columnName, newValue) {
      const originalValue = row[columnName];
      row[columnName] = newValue;
      this.$emit("cellDataModified", originalValue, newValue, columnName, row);
    },
  },
};
</script>
