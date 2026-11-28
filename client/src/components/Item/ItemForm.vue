<template>
  <!-- The fields Add Item and Edit Item share, in the order an item gets
       listed: photos; what it is; title and description; price and shipping;
       owner and acquisition; listing and sale last. Both pages use this one
       layout so they can't drift apart; each page keeps its own loading,
       saving and handlers (the events below). Fields only an existing item
       can have are shown disabled on Add. -->
  <div>
    <b-alert :model-value="form.identifyStatus === 'identifying'" variant="info">
      Identifying this item from its photos… Reload in a minute to see what was filled in.
    </b-alert>
    <b-alert :model-value="form.identifyStatus === 'failed'" variant="danger">
      Identifying from the photos didn't finish: {{ form.identifyError }}. Fill in the rest by hand.
    </b-alert>

    <h2 class="item-form-section">Photos</h2>
    <b-row class="m-0 p-0">
      <b-col xs="5" class="m-0 ps-0 pe-2">
        <CameraInput @photo-taken="$emit('photo-taken', $event)" />
      </b-col>
      <b-col xs="auto" class="m-0 ps-0 pe-0">
        <ImageView
          :images="form.images"
          :edit="true"
          @delete-image="$emit('delete-image', $event)"
          @move-image-left="$emit('move-image-left', $event)"
          @move-image-right="$emit('move-image-right', $event)"
        />
      </b-col>
    </b-row>

    <h2 class="item-form-section">What it is</h2>
    <b-alert :model-value="noteLines.length > 0 || lookupLines.length > 0" variant="secondary">
      <template v-if="noteLines.length">
        <b>Also read from the photos:</b>
        <ul class="mb-0">
          <li v-for="(note, index) in noteLines" :key="index">{{ note }}</li>
        </ul>
      </template>
      <template v-if="lookupLines.length">
        <b>Looked up:</b>
        <ul class="mb-0">
          <li v-for="(fact, index) in lookupLines" :key="index">{{ fact }}</li>
        </ul>
      </template>
    </b-alert>
    <b-container fluid class="m-0 p-0">
      <b-row class="m-0 p-0">
        <b-col xs="6" class="m-0 ps-0 pe-2">
          <SelectInput
            v-model="form.templateId"
            label="Template"
            :options="templateOptions"
            @update:model-value="$emit('change-template', $event)"
          />
        </b-col>
        <b-col xs="6" class="m-0 p-0">
          <TextInput
            v-model="form.upc"
            label="UPC"
            @update:model-value="$emit('lookup-product', $event)"
            @keydown.enter.prevent
          />
        </b-col>
      </b-row>
    </b-container>
    <EbayCategoryChooser
      :key="form.ebayCategoryId"
      v-model="form.ebayCategoryId"
      @update:model-value="$emit('change-category', $event)"
    />
    <b-container fluid class="p-0">
      <b-row class="m-0 p-0">
        <b-col xs="6" class="m-0 ps-0 pe-2">
          <SelectInput
            v-model="form.ebayConditionId"
            label="Condition"
            :options="conditions"
            @update:model-value="$emit('change-specifics')"
          />
        </b-col>
        <b-col v-if="parseInt(form.ebayConditionId) === 4000" xs="6" class="m-0 p-0">
          <SelectInput
            v-model="form.ebayCardConditionValueId"
            label="Card Condition"
            :options="ebayCardConditionOptions"
          />
        </b-col>
      </b-row>
    </b-container>
    <SpecificInput v-model="form.specifics" @update:model-value="$emit('change-specifics')" />

    <h2 class="item-form-section">Title and description</h2>
    <b-container fluid class="section">
      <b-row>
        <b-col cols="11">
          <h1>Prompt</h1>
          <b-form-textarea v-model="form.prompt" rows="2" max-rows="10" />
        </b-col>
        <b-col>
          <b-button variant="primary" style="margin-top: 10px" @click="$emit('generate')">Generate</b-button>
        </b-col>
      </b-row>
    </b-container>
    <TextInput
      v-model="form.title"
      label="Title"
      :required="true"
      :max-length="75"
      :min-length="50"
      :check-state="true"
    />
    <b-container fluid class="section">
      <h1>Description</h1>
      <b-form-textarea v-model="form.description" rows="5" max-rows="10" />
    </b-container>

    <h2 class="item-form-section">Price and shipping</h2>
    <b-container fluid class="p-0">
      <b-row class="m-0 p-0">
        <b-col xs="6" class="m-0 ps-0 pe-2">
          <TextInput v-model="form.price" label="Price" />
        </b-col>
        <b-col xs="6" class="m-0 p-0">
          <TextInput v-model="form.quantity" label="Quantity" />
        </b-col>
      </b-row>
    </b-container>
    <b-container fluid class="m-0 p-0">
      <b-row class="m-0 p-0">
        <b-col xs="6" class="m-0 ps-0 pe-2">
          <ShippingInput :weight="form.weight" :size="form.size" />
        </b-col>
        <b-col xs="6" class="m-0 p-0">
          <SelectInput
            v-model="form.shippingType"
            label="Shipping Type"
            :options="shippingTypeOptions"
            @update:model-value="$emit('change-shipping-type', $event)"
          />
          <TextInput v-model="form.shippingPrice" label="Shipping Price" :disabled="true" />
        </b-col>
      </b-row>
    </b-container>

    <h2 class="item-form-section">Owner and acquisition</h2>
    <b-container fluid class="m-0 p-0">
      <b-row class="m-0 p-0">
        <b-col xs="6" class="m-0 ps-0 pe-2">
          <SelectInput v-model="form.ownerId" label="Item Owner" :options="owners" :required="true" />
        </b-col>
        <b-col xs="6" class="m-0 p-0">
          <SelectInput v-model="form.listingUserId" label="Listing User" :options="users" />
        </b-col>
      </b-row>
      <b-row class="m-0 pt-2">
        <b-col xs="6" class="m-0 ps-0 pe-2">
          <SelectInput v-model="form.acquisitionId" label="Acquisition" :options="acquisitions" />
        </b-col>
        <b-col xs="6" class="m-0 p-0">
          <TextInput v-model="form.location" label="Location" />
        </b-col>
      </b-row>
    </b-container>

    <h2 class="item-form-section">Listing and sale</h2>
    <b-container fluid class="m-0 p-0">
      <b-row class="m-0 p-0">
        <b-col xs="6" class="m-0 ps-0 pe-2">
          <TextInput v-model="form.ebayListingId" label="eBay Listing ID" :disabled="isAdd" />
        </b-col>
        <b-col xs="6" class="m-0 p-0">
          <TextInput v-model="form.quantitySold" label="Sold Quantity" :disabled="isAdd" />
        </b-col>
      </b-row>
      <b-row class="m-0 p-0">
        <b-col xs="6" class="m-0 ps-0 pe-2">
          <DateInput v-model="form.soldAt" label="Sold At" :disabled="isAdd" />
        </b-col>
        <b-col xs="6" class="m-0 p-0">
          <DateInput v-model="form.endedAt" label="Ended At" :disabled="isAdd" />
        </b-col>
      </b-row>
    </b-container>
  </div>
</template>

<script>
import EbayCategoryChooser from "@/components/EbayCategoryChooser";
import SpecificInput from "@/components/SpecificInput";
import ShippingInput from "@/components/ShippingInput";
import ImageView from "@/components/ImageView";
import CameraInput from "@/components/CameraInput";
import TextInput from "@/components/TextInput";
import SelectInput from "@/components/SelectInput";
import DateInput from "@/components/DateInput";

export default {
  components: {
    EbayCategoryChooser,
    SpecificInput,
    ShippingInput,
    ImageView,
    CameraInput,
    TextInput,
    SelectInput,
    DateInput,
  },
  props: {
    // "add" or "edit".
    mode: { type: String, required: true },
    // The page's own reactive form object. The fields here edit it in place:
    // it's one item shared by the page and its layout, not a copy.
    item: { type: Object, required: true },
    templateOptions: { type: Array, default: () => [] },
    users: { type: Array, default: () => [] },
    owners: { type: Array, default: () => [] },
    acquisitions: { type: Array, default: () => [] },
    conditions: { type: Array, default: () => [] },
    ebayCardConditionOptions: { type: Array, default: () => [] },
    shippingTypeOptions: { type: Array, default: () => [] },
  },
  emits: [
    "change-template",
    "lookup-product",
    "change-category",
    "change-specifics",
    "change-shipping-type",
    "generate",
    "photo-taken",
    "delete-image",
    "move-image-left",
    "move-image-right",
  ],
  computed: {
    form() {
      return this.item;
    },
    isAdd() {
      return this.mode === "add";
    },
    noteLines() {
      return (this.item.identifyNotes || "").split("\n").filter((line) => line.trim());
    },
    lookupLines() {
      return (this.item.identifyLookups || "").split("\n").filter((line) => line.trim());
    },
  },
};
</script>

<style scoped>
.item-form-section {
  font-size: 1.1rem;
  font-weight: 600;
  margin: 1.25rem 0 0.25rem;
  padding-bottom: 0.25rem;
  border-bottom: 1px solid var(--bs-border-color, #dee2e6);
}
</style>
