import { createSlice } from "@reduxjs/toolkit";

export const EMPTY_FORM = {
  hcpName: "",
  interactionType: "",
  date: "",
  time: "",
  location: "",
  attendees: "",
  topicsDiscussed: "",
  materialsShared: "",
  sentiment: "",
  followUpAction: "",
};

const initialState = {
  fields: { ...EMPTY_FORM },
  trace: {},
  justFilled: {},
  complianceFlag: "",
};

const formSlice = createSlice({
  name: "form",
  initialState,
  reducers: {
    updateField(state, action) {
      const { key, value } = action.payload;
      state.fields[key] = value;
    },
    applyUpdates(state, action) {
      const { updates = {}, trace = {} } = action.payload;
      state.fields = { ...state.fields, ...updates };
      state.trace = { ...state.trace, ...trace };
      state.justFilled = {};
      Object.keys(updates).forEach((k) => {
        state.justFilled[k] = true;
      });
    },
    clearFlash(state) {
      state.justFilled = {};
    },
    setComplianceFlag(state, action) {
      state.complianceFlag = action.payload;
    },
    resetForm(state) {
      state.fields = { ...EMPTY_FORM };
      state.trace = {};
      state.justFilled = {};
      state.complianceFlag = "";
    },
  },
});

export const { updateField, applyUpdates, clearFlash, setComplianceFlag, resetForm } =
  formSlice.actions;
export default formSlice.reducer;
