// Format database status strings for display
export const formatStatus = (status) => {
  return status ? status.charAt(0).toUpperCase() + status.slice(1) : "";
};

// Format order type for database (lowercase with hyphen)
export const formatOrderTypeForDb = (orderType) => {
  return orderType ? orderType.toLowerCase().replace(" ", "-") : "";
};
