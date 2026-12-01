import java.sql.*;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.YearMonth;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.stream.Collectors;

/**
 * JAVA-P070: Tailoring Order and Fitting Planner
 *
 * All-In-One Self-Contained Java Application implementing:
 * 1. Register customers with contact info, garment categories & measurement records (HashMap<String, Double>).
 * 2. Create tailoring orders containing garment type, quantity, required alterations & expected delivery dates.
 * 3. Schedule fitting appointments and prevent overlapping appointments for the same tailor.
 * 4. Track orders through Measurements Taken, Cutting, Stitching, Fitting and Ready for Delivery stages.
 * 5. Calculate tailoring charges and generate pending orders, upcoming fittings and monthly revenue reports.
 *
 * Core Java Concepts: OOP, ArrayList, HashMap, Comparator, JDBC, Stream API.
 */
public class TailoringPlannerApp {

    // =========================================================================
    // 1. ENUMS (GarmentCategory, OrderStatus, FittingStatus)
    // =========================================================================

    public enum GarmentCategory {
        TWO_PIECE_SUIT("2-Piece Suit", 280.0, 14, Arrays.asList("Chest", "Waist", "Hips", "Shoulder Width", "Sleeve Length", "Jacket Length", "Inseam")),
        THREE_PIECE_SUIT("3-Piece Suit", 360.0, 18, Arrays.asList("Chest", "Waist", "Hips", "Shoulder Width", "Sleeve Length", "Jacket Length", "Vest Length", "Inseam")),
        TUXEDO("Tuxedo", 400.0, 21, Arrays.asList("Chest", "Waist", "Hips", "Shoulder Width", "Sleeve Length", "Jacket Length", "Lapel Width")),
        DRESS_SHIRT("Dress Shirt", 55.0, 7, Arrays.asList("Collar / Neck", "Chest", "Waist", "Shoulder Width", "Sleeve Length", "Shirt Length")),
        TROUSERS("Custom Trousers", 75.0, 7, Arrays.asList("Waist", "Hips", "Inseam", "Outseam", "Thigh Circumference", "Bottom Hem")),
        EVENING_DRESS("Evening Dress", 220.0, 16, Arrays.asList("Bust", "Underbust", "Waist", "High Hips", "Low Hips", "Waist to Floor", "Sleeve Length")),
        BLAZER("Casual Blazer", 190.0, 10, Arrays.asList("Chest", "Waist", "Shoulder Width", "Sleeve Length", "Jacket Length")),
        TRADITIONAL_SHERWANI("Traditional Sherwani", 260.0, 14, Arrays.asList("Chest", "Waist", "Hips", "Shoulder Width", "Sleeve Length", "Kurta Length", "Pajama Length"));

        private final String displayName;
        private final double basePrice;
        private final int standardLeadDays;
        private final List<String> standardMeasurementFields;

        GarmentCategory(String displayName, double basePrice, int standardLeadDays, List<String> fields) {
            this.displayName = displayName;
            this.basePrice = basePrice;
            this.standardLeadDays = standardLeadDays;
            this.standardMeasurementFields = Collections.unmodifiableList(fields);
        }

        public String getDisplayName() { return displayName; }
        public double getBasePrice() { return basePrice; }
        public int getStandardLeadDays() { return standardLeadDays; }
        public List<String> getStandardMeasurementFields() { return standardMeasurementFields; }
    }

    public enum OrderStatus {
        MEASUREMENTS_TAKEN(1, "Measurements Taken"),
        CUTTING(2, "Cutting"),
        STITCHING(3, "Stitching"),
        FITTING(4, "Fitting"),
        READY_FOR_DELIVERY(5, "Ready for Delivery"),
        DELIVERED(6, "Delivered"),
        CANCELLED(99, "Cancelled");

        private final int step;
        private final String displayName;

        OrderStatus(int step, String displayName) {
            this.step = step;
            this.displayName = displayName;
        }

        public int getStep() { return step; }
        public String getDisplayName() { return displayName; }

        public boolean canTransitionTo(OrderStatus next) {
            if (this == next || this == DELIVERED || this == CANCELLED) return false;
            if (next == CANCELLED) return true;
            switch (this) {
                case MEASUREMENTS_TAKEN: return next == CUTTING;
                case CUTTING: return next == STITCHING;
                case STITCHING: return next == FITTING || next == READY_FOR_DELIVERY;
                case FITTING: return next == STITCHING || next == READY_FOR_DELIVERY;
                case READY_FOR_DELIVERY: return next == DELIVERED || next == FITTING || next == STITCHING;
                default: return false;
            }
        }
    }

    public enum FittingStatus {
        SCHEDULED, COMPLETED, RESCHEDULED, CANCELLED
    }

    // =========================================================================
    // 2. DOMAIN EXCEPTIONS
    // =========================================================================

    public static class TailorOverlapException extends Exception {
        private final int tailorId;
        private final String tailorName;
        private final LocalDateTime requestedStart;
        private final LocalDateTime requestedEnd;
        private final int conflictingAptId;

        public TailorOverlapException(int tailorId, String tailorName, LocalDateTime reqStart, LocalDateTime reqEnd, int conflictingAptId) {
            super(String.format("Fitting collision for Tailor '%s' (ID #%d): Requested [%s - %s] overlaps with existing Appointment #%d.",
                    tailorName, tailorId,
                    reqStart.format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm")),
                    reqEnd.format(DateTimeFormatter.ofPattern("HH:mm")),
                    conflictingAptId));
            this.tailorId = tailorId;
            this.tailorName = tailorName;
            this.requestedStart = reqStart;
            this.requestedEnd = reqEnd;
            this.conflictingAptId = conflictingAptId;
        }

        public int getTailorId() { return tailorId; }
        public String getTailorName() { return tailorName; }
        public int getConflictingAptId() { return conflictingAptId; }
    }

    public static class InvalidStageTransitionException extends Exception {
        public InvalidStageTransitionException(int orderId, OrderStatus from, OrderStatus to) {
            super(String.format("Cannot transition Order #%d from '%s' to '%s'.", orderId, from.getDisplayName(), to.getDisplayName()));
        }
    }

    // =========================================================================
    // 3. MODELS (OOP, ArrayList, HashMap)
    // =========================================================================

    public static class MeasurementProfile {
        private int profileId;
        private int customerId;
        private GarmentCategory garmentCategory;
        private String unit;
        private String fitPreference;
        private final HashMap<String, Double> measurements = new HashMap<>();
        private LocalDate recordedDate;
        private String notes;

        public MeasurementProfile(int profileId, int customerId, GarmentCategory cat, String unit, String fit,
                                  Map<String, Double> data, LocalDate date, String notes) {
            this.profileId = profileId;
            this.customerId = customerId;
            this.garmentCategory = cat;
            this.unit = unit;
            this.fitPreference = fit;
            if (data != null) this.measurements.putAll(data);
            this.recordedDate = date != null ? date : LocalDate.now();
            this.notes = notes != null ? notes : "";
        }

        public int getProfileId() { return profileId; }
        public void setProfileId(int id) { this.profileId = id; }
        public int getCustomerId() { return customerId; }
        public GarmentCategory getGarmentCategory() { return garmentCategory; }
        public String getUnit() { return unit; }
        public String getFitPreference() { return fitPreference; }
        public HashMap<String, Double> getMeasurements() { return new HashMap<>(measurements); }
        public LocalDate getRecordedDate() { return recordedDate; }
        public String getNotes() { return notes; }
    }

    public static class Customer {
        private int customerId;
        private String fullName;
        private String phoneNumber;
        private String email;
        private String address;
        private LocalDate registrationDate;
        private final ArrayList<GarmentCategory> preferredCategories = new ArrayList<>();
        private final ArrayList<MeasurementProfile> measurementProfiles = new ArrayList<>();

        public Customer(int customerId, String fullName, String phoneNumber, String email, String address, LocalDate regDate) {
            this.customerId = customerId;
            this.fullName = fullName;
            this.phoneNumber = phoneNumber;
            this.email = email;
            this.address = address;
            this.registrationDate = regDate != null ? regDate : LocalDate.now();
        }

        public int getCustomerId() { return customerId; }
        public void setCustomerId(int id) { this.customerId = id; }
        public String getFullName() { return fullName; }
        public String getPhoneNumber() { return phoneNumber; }
        public String getEmail() { return email; }
        public String getAddress() { return address; }
        public LocalDate getRegistrationDate() { return registrationDate; }
        public ArrayList<GarmentCategory> getPreferredCategories() { return new ArrayList<>(preferredCategories); }
        public void addPreferredCategory(GarmentCategory cat) { if (!preferredCategories.contains(cat)) preferredCategories.add(cat); }
        public ArrayList<MeasurementProfile> getMeasurementProfiles() { return new ArrayList<>(measurementProfiles); }
        public void addMeasurementProfile(MeasurementProfile p) { measurementProfiles.add(p); addPreferredCategory(p.getGarmentCategory()); }
    }

    public static class Alteration {
        private int alterationId;
        private String description;
        private double cost;

        public Alteration(String description, double cost) {
            this.description = description;
            this.cost = cost;
        }

        public Alteration(int id, String desc, double cost) {
            this.alterationId = id;
            this.description = desc;
            this.cost = cost;
        }

        public int getAlterationId() { return alterationId; }
        public String getDescription() { return description; }
        public double getCost() { return cost; }
    }

    public static class OrderItem {
        private int itemId;
        private GarmentCategory garmentCategory;
        private int quantity;
        private String fabricSource;
        private String fabricDescription;
        private double unitBasePrice;
        private double fabricCostPerUnit;
        private final ArrayList<Alteration> alterations = new ArrayList<>();

        public OrderItem(GarmentCategory category, int quantity, String fabricSource, String fabricDescription,
                         double basePrice, double fabricCost) {
            this.garmentCategory = category;
            this.quantity = Math.max(1, quantity);
            this.fabricSource = fabricSource;
            this.fabricDescription = fabricDescription;
            this.unitBasePrice = basePrice;
            this.fabricCostPerUnit = fabricCost;
        }

        public int getItemId() { return itemId; }
        public void setItemId(int id) { this.itemId = id; }
        public GarmentCategory getGarmentCategory() { return garmentCategory; }
        public int getQuantity() { return quantity; }
        public String getFabricDescription() { return fabricDescription; }
        public double getUnitBasePrice() { return unitBasePrice; }
        public double getFabricCostPerUnit() { return fabricCostPerUnit; }
        public ArrayList<Alteration> getAlterations() { return new ArrayList<>(alterations); }
        public void addAlteration(Alteration alt) { alterations.add(alt); }

        public double getUnitAlterationsCost() {
            return alterations.stream().mapToDouble(Alteration::getCost).sum();
        }

        public double getUnitPrice() {
            return unitBasePrice + fabricCostPerUnit + getUnitAlterationsCost();
        }

        public double getItemTotal() {
            return getUnitPrice() * quantity;
        }
    }

    public static class StageHistory {
        private final int historyId;
        private final OrderStatus fromStage;
        private final OrderStatus toStage;
        private final LocalDateTime timestamp;
        private final String updatedBy;
        private final String remarks;

        public StageHistory(int historyId, OrderStatus from, OrderStatus to, LocalDateTime ts, String by, String rem) {
            this.historyId = historyId;
            this.fromStage = from;
            this.toStage = to;
            this.timestamp = ts;
            this.updatedBy = by;
            this.remarks = rem;
        }

        public OrderStatus getFromStage() { return fromStage; }
        public OrderStatus getToStage() { return toStage; }
        public LocalDateTime getTimestamp() { return timestamp; }
        public String getUpdatedBy() { return updatedBy; }
        public String getRemarks() { return remarks; }
    }

    public static class TailoringOrder {
        private int orderId;
        private int customerId;
        private String customerName;
        private LocalDate orderDate;
        private LocalDate expectedDeliveryDate;
        private OrderStatus currentStage;
        private boolean rushOrder;
        private double rushSurcharge;
        private double subtotal;
        private double taxAmount;
        private double discountAmount;
        private double totalAmount;
        private double advancePaid;
        private double balanceDue;
        private final ArrayList<OrderItem> items = new ArrayList<>();
        private final ArrayList<StageHistory> stageHistories = new ArrayList<>();

        public TailoringOrder(int orderId, int customerId, String customerName, LocalDate orderDate, LocalDate deliveryDate) {
            this.orderId = orderId;
            this.customerId = customerId;
            this.customerName = customerName;
            this.orderDate = orderDate != null ? orderDate : LocalDate.now();
            this.expectedDeliveryDate = deliveryDate;
            this.currentStage = OrderStatus.MEASUREMENTS_TAKEN;
        }

        public int getOrderId() { return orderId; }
        public void setOrderId(int id) { this.orderId = id; }
        public int getCustomerId() { return customerId; }
        public String getCustomerName() { return customerName; }
        public LocalDate getOrderDate() { return orderDate; }
        public LocalDate getExpectedDeliveryDate() { return expectedDeliveryDate; }
        public OrderStatus getCurrentStage() { return currentStage; }
        public void setCurrentStage(OrderStatus st) { this.currentStage = st; }
        public boolean isRushOrder() { return rushOrder; }
        public void setRushOrder(boolean r) { this.rushOrder = r; }
        public double getRushSurcharge() { return rushSurcharge; }
        public double getSubtotal() { return subtotal; }
        public double getTaxAmount() { return taxAmount; }
        public double getDiscountAmount() { return discountAmount; }
        public void setDiscountAmount(double d) { this.discountAmount = d; }
        public double getTotalAmount() { return totalAmount; }
        public double getAdvancePaid() { return advancePaid; }
        public void setAdvancePaid(double a) { this.advancePaid = a; }
        public double getBalanceDue() { return balanceDue; }
        public ArrayList<OrderItem> getItems() { return new ArrayList<>(items); }
        public void addItem(OrderItem it) { items.add(it); recalculate(); }
        public ArrayList<StageHistory> getStageHistories() { return new ArrayList<>(stageHistories); }
        public void addStageHistory(StageHistory sh) { stageHistories.add(sh); }

        public void recalculate() {
            this.subtotal = items.stream().mapToDouble(OrderItem::getItemTotal).sum();
            this.rushSurcharge = this.rushOrder ? Math.round(this.subtotal * 0.20 * 100.0) / 100.0 : 0.0;
            double taxable = Math.max(0.0, this.subtotal + this.rushSurcharge - this.discountAmount);
            this.taxAmount = Math.round(taxable * 0.08 * 100.0) / 100.0;
            this.totalAmount = Math.round((taxable + this.taxAmount) * 100.0) / 100.0;
            this.balanceDue = Math.max(0.0, Math.round((this.totalAmount - this.advancePaid) * 100.0) / 100.0);
        }
    }

    public static class Tailor {
        private final int tailorId;
        private final String name;
        private final GarmentCategory specialty;
        private final String phone;

        public Tailor(int id, String name, GarmentCategory spec, String phone) {
            this.tailorId = id;
            this.name = name;
            this.specialty = spec;
            this.phone = phone;
        }

        public int getTailorId() { return tailorId; }
        public String getName() { return name; }
        public GarmentCategory getSpecialty() { return specialty; }
        public String getPhone() { return phone; }
    }

    public static class FittingAppointment {
        private int appointmentId;
        private final int orderId;
        private final int customerId;
        private final String customerName;
        private final int tailorId;
        private final String tailorName;
        private final LocalDateTime startTime;
        private final LocalDateTime endTime;
        private final String sessionType;
        private FittingStatus status;
        private String notes;

        public FittingAppointment(int aptId, int orderId, int customerId, String customerName,
                                  int tailorId, String tailorName, LocalDateTime start, LocalDateTime end,
                                  String type, FittingStatus status, String notes) {
            this.appointmentId = aptId;
            this.orderId = orderId;
            this.customerId = customerId;
            this.customerName = customerName;
            this.tailorId = tailorId;
            this.tailorName = tailorName;
            this.startTime = start;
            this.endTime = end;
            this.sessionType = type;
            this.status = status != null ? status : FittingStatus.SCHEDULED;
            this.notes = notes != null ? notes : "";
        }

        public int getAppointmentId() { return appointmentId; }
        public void setAppointmentId(int id) { this.appointmentId = id; }
        public int getOrderId() { return orderId; }
        public String getCustomerName() { return customerName; }
        public int getTailorId() { return tailorId; }
        public String getTailorName() { return tailorName; }
        public LocalDateTime getStartTime() { return startTime; }
        public LocalDateTime getEndTime() { return endTime; }
        public String getSessionType() { return sessionType; }
        public FittingStatus getStatus() { return status; }
        public void setStatus(FittingStatus st) { this.status = st; }
        public String getNotes() { return notes; }

        public boolean overlapsWith(LocalDateTime start, LocalDateTime end) {
            return this.startTime.isBefore(end) && start.isBefore(this.endTime);
        }
    }

    // =========================================================================
    // 4. COMPARATORS (Comparator concept)
    // =========================================================================

    public static class OrderDeliveryDateComparator implements Comparator<TailoringOrder> {
        @Override
        public int compare(TailoringOrder o1, TailoringOrder o2) {
            int cmp = o1.getExpectedDeliveryDate().compareTo(o2.getExpectedDeliveryDate());
            return cmp != 0 ? cmp : Integer.compare(o1.getOrderId(), o2.getOrderId());
        }
    }

    public static class AppointmentDateTimeComparator implements Comparator<FittingAppointment> {
        @Override
        public int compare(FittingAppointment a1, FittingAppointment a2) {
            int cmp = a1.getStartTime().compareTo(a2.getStartTime());
            return cmp != 0 ? cmp : Integer.compare(a1.getTailorId(), a2.getTailorId());
        }
    }

    public static class CustomerNameComparator implements Comparator<Customer> {
        @Override
        public int compare(Customer c1, Customer c2) {
            return c1.getFullName().compareToIgnoreCase(c2.getFullName());
        }
    }

    // =========================================================================
    // 5. IN-MEMORY REPOSITORY / JDBC-READY STORE
    // =========================================================================

    private final List<Customer> customers = new ArrayList<>();
    private final List<Tailor> tailors = new ArrayList<>();
    private final List<TailoringOrder> orders = new ArrayList<>();
    private final List<FittingAppointment> appointments = new ArrayList<>();
    private int customerSeq = 1;
    private int orderSeq = 1;
    private int profileSeq = 1;
    private int aptSeq = 1;

    // --- Customer Logic ---
    public Customer registerCustomer(String name, String phone, String email, String address, List<GarmentCategory> cats) {
        Customer c = new Customer(customerSeq++, name, phone, email, address, LocalDate.now());
        if (cats != null) cats.forEach(c::addPreferredCategory);
        customers.add(c);
        return c;
    }

    public MeasurementProfile recordMeasurements(int customerId, GarmentCategory cat, String unit, String fit,
                                                 Map<String, Double> dims, String notes) {
        Customer c = customers.stream().filter(cust -> cust.getCustomerId() == customerId).findFirst().orElseThrow();
        MeasurementProfile mp = new MeasurementProfile(profileSeq++, customerId, cat, unit, fit, dims, LocalDate.now(), notes);
        c.addMeasurementProfile(mp);
        return mp;
    }

    public List<Customer> getAllCustomersSortedByName() {
        return customers.stream().sorted(new CustomerNameComparator()).collect(Collectors.toList());
    }

    // --- Order Logic ---
    public TailoringOrder placeOrder(int customerId, List<OrderItem> items, LocalDate deliveryDate, boolean rush, double advance, double discount) {
        Customer c = customers.stream().filter(cust -> cust.getCustomerId() == customerId).findFirst().orElseThrow();
        TailoringOrder order = new TailoringOrder(orderSeq++, customerId, c.getFullName(), LocalDate.now(), deliveryDate);
        order.setRushOrder(rush);
        order.setDiscountAmount(discount);
        order.setAdvancePaid(advance);
        items.forEach(order::addItem);
        order.recalculate();
        order.addStageHistory(new StageHistory(1, null, OrderStatus.MEASUREMENTS_TAKEN, LocalDateTime.now(), "Front Desk", "Order Placed"));
        orders.add(order);
        return order;
    }

    public void transitionOrderStage(int orderId, OrderStatus nextStage, String staffName, String remarks) throws InvalidStageTransitionException {
        TailoringOrder order = orders.stream().filter(o -> o.getOrderId() == orderId).findFirst().orElseThrow();
        if (!order.getCurrentStage().canTransitionTo(nextStage)) {
            throw new InvalidStageTransitionException(orderId, order.getCurrentStage(), nextStage);
        }
        order.addStageHistory(new StageHistory(order.getStageHistories().size() + 1, order.getCurrentStage(), nextStage, LocalDateTime.now(), staffName, remarks));
        order.setCurrentStage(nextStage);
    }

    // --- Fitting & Overlap Prevention Logic ---
    public FittingAppointment scheduleFitting(int orderId, int customerId, int tailorId, LocalDateTime start, LocalDateTime end, String type, String notes)
            throws TailorOverlapException {
        Tailor tailor = tailors.stream().filter(t -> t.getTailorId() == tailorId).findFirst().orElseThrow();
        Customer customer = customers.stream().filter(c -> c.getCustomerId() == customerId).findFirst().orElseThrow();

        // Stream API overlap detection for the same tailor:
        Optional<FittingAppointment> conflict = appointments.stream()
                .filter(a -> a.getTailorId() == tailorId)
                .filter(a -> a.getStatus() == FittingStatus.SCHEDULED || a.getStatus() == FittingStatus.RESCHEDULED)
                .filter(a -> a.overlapsWith(start, end))
                .findFirst();

        if (conflict.isPresent()) {
            throw new TailorOverlapException(tailorId, tailor.getName(), start, end, conflict.get().getAppointmentId());
        }

        FittingAppointment apt = new FittingAppointment(aptSeq++, orderId, customerId, customer.getFullName(),
                tailorId, tailor.getName(), start, end, type, FittingStatus.SCHEDULED, notes);
        appointments.add(apt);
        return apt;
    }

    // --- Reports (Stream API & Comparators) ---
    public List<TailoringOrder> getPendingOrdersReport() {
        return orders.stream()
                .filter(o -> o.getCurrentStage() != OrderStatus.DELIVERED && o.getCurrentStage() != OrderStatus.CANCELLED)
                .sorted(new OrderDeliveryDateComparator()) // Custom Comparator
                .collect(Collectors.toList());
    }

    public List<FittingAppointment> getUpcomingFittingsReport() {
        return appointments.stream()
                .filter(a -> a.getStatus() == FittingStatus.SCHEDULED)
                .sorted(new AppointmentDateTimeComparator()) // Custom Comparator
                .collect(Collectors.toList());
    }

    public Map<YearMonth, Double> getMonthlyRevenueReport() {
        return orders.stream()
                .filter(o -> o.getCurrentStage() != OrderStatus.CANCELLED)
                .collect(Collectors.groupingBy(
                        o -> YearMonth.from(o.getOrderDate()),
                        HashMap::new,
                        Collectors.summingDouble(TailoringOrder::getTotalAmount)
                ));
    }

    public Map<GarmentCategory, Double> getRevenueByGarmentCategory() {
        return orders.stream()
                .filter(o -> o.getCurrentStage() != OrderStatus.CANCELLED)
                .flatMap(o -> o.getItems().stream())
                .collect(Collectors.groupingBy(
                        OrderItem::getGarmentCategory,
                        HashMap::new,
                        Collectors.summingDouble(OrderItem::getItemTotal)
                ));
    }

    // =========================================================================
    // 6. MAIN APPLICATION DEMONSTRATOR
    // =========================================================================

    public static void main(String[] args) {
        System.out.println("================================================================================");
        System.out.println("            JAVA-P070: TAILORING ORDER AND FITTING PLANNER (JAVA SE)            ");
        System.out.println("================================================================================");

        TailoringPlannerApp app = new TailoringPlannerApp();

        // 1. Setup Master Tailors
        app.tailors.add(new Tailor(1, "Master Giovanni Rossi", GarmentCategory.THREE_PIECE_SUIT, "+1-212-555-0101"));
        app.tailors.add(new Tailor(2, "Madame Claire Dubois", GarmentCategory.EVENING_DRESS, "+1-212-555-0102"));
        app.tailors.add(new Tailor(3, "Devraj Patel", GarmentCategory.TRADITIONAL_SHERWANI, "+1-212-555-0103"));

        // 2. Functional Req 1: Register Customers & Record Measurements (HashMap)
        System.out.println("\n>>> [REQ 1] Register Customers & Measurement Profiles (HashMap):");
        Customer alex = app.registerCustomer("Alexander Sterling", "+1-212-555-0182", "alex@bespoke.com", "742 Fifth Ave", Arrays.asList(GarmentCategory.TWO_PIECE_SUIT, GarmentCategory.DRESS_SHIRT));
        Customer evelyn = app.registerCustomer("Lady Evelyn Montgomery", "+1-212-555-0199", "evelyn@heritage.org", "104 Park Ave", Collections.singletonList(GarmentCategory.EVENING_DRESS));
        Customer vikram = app.registerCustomer("Dr. Vikram Malhotra", "+1-212-555-0214", "vikram@health.org", "55 Central Park", Collections.singletonList(GarmentCategory.TRADITIONAL_SHERWANI));

        Map<String, Double> suitMeasurements = new HashMap<>();
        suitMeasurements.put("Chest", 42.0);
        suitMeasurements.put("Waist", 35.5);
        suitMeasurements.put("Shoulder Width", 18.75);
        suitMeasurements.put("Sleeve Length", 25.5);
        suitMeasurements.put("Inseam", 32.0);
        app.recordMeasurements(alex.getCustomerId(), GarmentCategory.TWO_PIECE_SUIT, "INCHES", "SLIM", suitMeasurements, "Athletic cut, soft shoulder");

        System.out.println("Registered Customers (Sorted by Name via CustomerNameComparator):");
        app.getAllCustomersSortedByName().forEach(c -> System.out.printf("  * Customer #%d: %s (Phone: %s, Profiles: %d)\n",
                c.getCustomerId(), c.getFullName(), c.getPhoneNumber(), c.getMeasurementProfiles().size()));

        // 3. Functional Req 2: Create Tailoring Orders with Alterations & Delivery Dates
        System.out.println("\n>>> [REQ 2] Create Tailoring Orders with Alterations & Charges Calculation:");
        List<OrderItem> items1 = new ArrayList<>();
        OrderItem suitItem = new OrderItem(GarmentCategory.TWO_PIECE_SUIT, 1, "STORE_PREMIUM", "Italian Wool Super 130s Navy", 280.0, 60.0);
        suitItem.addAlteration(new Alteration("Taper trousers hem opening", 20.0));
        suitItem.addAlteration(new Alteration("Add silk lapel pick-stitching", 30.0));
        items1.add(suitItem);

        OrderItem shirtItem = new OrderItem(GarmentCategory.DRESS_SHIRT, 2, "STORE_STANDARD", "Egyptian Cotton White", 55.0, 20.0);
        shirtItem.addAlteration(new Alteration("Embroider cuff monogram 'A.S.'", 15.0));
        items1.add(shirtItem);

        TailoringOrder order1 = app.placeOrder(alex.getCustomerId(), items1, LocalDate.now().plusDays(10), false, 250.0, 20.0);
        System.out.printf("Created Order #%d for %s:\n", order1.getOrderId(), alex.getFullName());
        System.out.printf("  Subtotal: $%.2f | Tax (8%%): $%.2f | Total: $%.2f | Advance: $%.2f | Balance Due: $%.2f\n",
                order1.getSubtotal(), order1.getTaxAmount(), order1.getTotalAmount(), order1.getAdvancePaid(), order1.getBalanceDue());

        // Order 2 (Evening Gown for Evelyn)
        List<OrderItem> items2 = new ArrayList<>();
        OrderItem dressItem = new OrderItem(GarmentCategory.EVENING_DRESS, 1, "STORE_LUXURY", "Emerald Silk Charmeuse", 220.0, 120.0);
        dressItem.addAlteration(new Alteration("Shorten train by 3 inches", 35.0));
        items2.add(dressItem);
        TailoringOrder order2 = app.placeOrder(evelyn.getCustomerId(), items2, LocalDate.now().plusDays(5), false, 200.0, 0.0);

        // 4. Functional Req 4: Track Orders through Stages
        System.out.println("\n>>> [REQ 4] Track Orders Through Lifecycle Stages:");
        try {
            System.out.printf("Order #%d initial stage: [%s]\n", order1.getOrderId(), order1.getCurrentStage().getDisplayName());
            app.transitionOrderStage(order1.getOrderId(), OrderStatus.CUTTING, "Master Giovanni", "Cloth sheared");
            System.out.printf("Transitioned to: [%s]\n", order1.getCurrentStage().getDisplayName());
            app.transitionOrderStage(order1.getOrderId(), OrderStatus.STITCHING, "Anna", "Basting assembly");
            System.out.printf("Transitioned to: [%s]\n", order1.getCurrentStage().getDisplayName());
            app.transitionOrderStage(order1.getOrderId(), OrderStatus.FITTING, "Master Giovanni", "Prepared for first fitting");
            System.out.printf("Transitioned to: [%s]\n", order1.getCurrentStage().getDisplayName());

            // Test Invalid transition
            System.out.println("Testing invalid jump (FITTING directly to DELIVERED):");
            app.transitionOrderStage(order1.getOrderId(), OrderStatus.DELIVERED, "Staff", "Skip");
        } catch (InvalidStageTransitionException ex) {
            System.out.println("  [EXPECTED WORKFLOW EXCEPTION] " + ex.getMessage());
        }

        // 5. Functional Req 3: Schedule Fitting Appointments & Overlap Prevention
        System.out.println("\n>>> [REQ 3] Schedule Fitting Appointments & Prevent Overlapping for Same Tailor:");
        LocalDateTime slot1Start = LocalDateTime.of(LocalDate.now().plusDays(2), LocalTime.of(14, 0));
        LocalDateTime slot1End = slot1Start.plusMinutes(45); // 14:00 - 14:45

        try {
            FittingAppointment apt1 = app.scheduleFitting(order1.getOrderId(), alex.getCustomerId(), 1, slot1Start, slot1End, "FIRST_BASTING", "Suit chest & sleeve pitch check");
            System.out.printf("  [SUCCESS] Booked Apt #%d for Master Giovanni Rossi (14:00 - 14:45)\n", apt1.getAppointmentId());

            // Attempt overlapping appointment for the same tailor (14:30 - 15:15)
            System.out.println("  Attempting overlapping appointment for Master Giovanni Rossi at 14:30 - 15:15...");
            LocalDateTime overlapStart = LocalDateTime.of(LocalDate.now().plusDays(2), LocalTime.of(14, 30));
            LocalDateTime overlapEnd = overlapStart.plusMinutes(45);
            app.scheduleFitting(order2.getOrderId(), evelyn.getCustomerId(), 1, overlapStart, overlapEnd, "SECOND_FITTING", "Collision test");
        } catch (TailorOverlapException ex) {
            System.out.println("  [COLLISION CAUGHT & PREVENTED] " + ex.getMessage());
        }

        // Book valid adjacent slot at 15:00 - 15:45
        try {
            LocalDateTime slot2Start = LocalDateTime.of(LocalDate.now().plusDays(2), LocalTime.of(15, 0));
            LocalDateTime slot2End = slot2Start.plusMinutes(45);
            FittingAppointment apt2 = app.scheduleFitting(order2.getOrderId(), evelyn.getCustomerId(), 1, slot2Start, slot2End, "FIRST_BASTING", "Adjacent valid slot");
            System.out.printf("  [SUCCESS] Booked Apt #%d for Master Giovanni Rossi (15:00 - 15:45)\n", apt2.getAppointmentId());
        } catch (Exception e) {
            System.err.println(e.getMessage());
        }

        // 6. Functional Req 5: Generate Management Reports (Stream API & Comparators)
        System.out.println("\n>>> [REQ 5] Management Reports Generated via Java Stream API & Comparators:");

        System.out.println("\n--- 1. PENDING ORDERS REPORT (Sorted by Delivery Urgency) ---");
        List<TailoringOrder> pending = app.getPendingOrdersReport();
        System.out.printf("%-10s %-25s %-20s %-12s %-10s %-12s\n", "Order ID", "Customer", "Current Stage", "Due Date", "Total", "Balance Due");
        System.out.println("-------------------------------------------------------------------------------------");
        for (TailoringOrder o : pending) {
            System.out.printf("#%-9d %-25s %-20s %-12s $%-9.2f $%-11.2f\n",
                    o.getOrderId(), o.getCustomerName(), o.getCurrentStage().getDisplayName(),
                    o.getExpectedDeliveryDate(), o.getTotalAmount(), o.getBalanceDue());
        }

        System.out.println("\n--- 2. UPCOMING FITTINGS REPORT (Sorted Chronologically) ---");
        List<FittingAppointment> fittings = app.getUpcomingFittingsReport();
        System.out.printf("%-8s %-12s %-15s %-25s %-20s %-15s\n", "Apt ID", "Date", "Slot", "Master Tailor", "Customer", "Session");
        System.out.println("---------------------------------------------------------------------------------------------");
        for (FittingAppointment a : fittings) {
            System.out.printf("#%-7d %-12s %-15s %-25s %-20s %-15s\n",
                    a.getAppointmentId(),
                    a.getStartTime().toLocalDate(),
                    a.getStartTime().format(DateTimeFormatter.ofPattern("HH:mm")) + "-" + a.getEndTime().format(DateTimeFormatter.ofPattern("HH:mm")),
                    a.getTailorName(),
                    a.getCustomerName(),
                    a.getSessionType());
        }

        System.out.println("\n--- 3. MONTHLY REVENUE & CATEGORY BREAKDOWN ---");
        app.getMonthlyRevenueReport().forEach((month, gross) ->
                System.out.printf("Period [%s]: Gross Revenue Booked = $%.2f\n", month, gross));

        System.out.println("\nRevenue Breakdown by Garment Category:");
        app.getRevenueByGarmentCategory().forEach((cat, rev) ->
                System.out.printf("  - %-25s: $%.2f\n", cat.getDisplayName(), rev));

        System.out.println("\n================================================================================");
        System.out.println("                     JAVA APPLICATION EXECUTION COMPLETE                        ");
        System.out.println("================================================================================");
    }
}
