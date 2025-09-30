// Convert UI status to database status
export const getDbStatus = (uiStatus) => {
  switch (uiStatus) {
    case "Waiting":
      return "pending";
    case "In Progress":
      return "preparing";
    case "Done":
      return "completed";
    default:
      return uiStatus.toLowerCase();
  }
};

// Convert database status to UI status
export const getUiStatus = (dbStatus) => {
  switch (dbStatus?.toLowerCase()) {
    case "pending":
      return "Waiting";
    case "preparing":
      return "In Progress";
    case "completed":
      return "Done";
    case "cancelled":
      return "Cancelled";
    default:
      return "Waiting";
  }
};

// Get status color classes
export const getStatusColor = (status) => {
  switch (status?.toLowerCase()) {
    case "pending":
      return "text-yellow-600 border-yellow-300 bg-yellow-50";
    case "preparing":
      return "text-blue-600 border-blue-300 bg-blue-50";
    case "completed":
      return "text-green-600 border-green-300 bg-green-50";
    default:
      return "text-gray-700 border-gray-300 bg-gray-50";
  }
};
