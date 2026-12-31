SET NAMES utf8mb4;
SET time_zone = '+00:00';

-- 1. businesses

CREATE TABLE businesses (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    slug VARCHAR(50) NOT NULL,
    name VARCHAR(100) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_businesses_slug (slug),
    CONSTRAINT chk_businesses_slug CHECK (slug COLLATE utf8mb4_bin REGEXP '^[a-z0-9-]+$')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. users

CREATE TABLE users (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    email VARCHAR(150) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    name VARCHAR(100) NOT NULL,
    active TINYINT(1) NOT NULL DEFAULT 1,
    PRIMARY KEY (id),
    UNIQUE KEY uk_users_email (email),
    CONSTRAINT chk_users_active CHECK (active IN (0, 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. user_businesses

CREATE TABLE user_businesses (
    user_id INT UNSIGNED NOT NULL,
    business_id INT UNSIGNED NOT NULL,
    role ENUM('admin', 'seller') NOT NULL,
    PRIMARY KEY (user_id, business_id),
    KEY idx_ub_business (business_id),
    CONSTRAINT fk_ub_user FOREIGN KEY (user_id) REFERENCES users (id),
    CONSTRAINT fk_ub_business FOREIGN KEY (business_id) REFERENCES businesses (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. categories

CREATE TABLE categories (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    business_id INT UNSIGNED NOT NULL,
    name VARCHAR(100) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_categories_biz_id (business_id, id),
    UNIQUE KEY uk_categories_biz_name (business_id, name),
    CONSTRAINT fk_categories_business FOREIGN KEY (business_id) REFERENCES businesses (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. products

CREATE TABLE products (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    business_id INT UNSIGNED NOT NULL,
    category_id INT UNSIGNED NOT NULL,
    name VARCHAR(150) NOT NULL,
    active TINYINT(1) NOT NULL DEFAULT 1,
    PRIMARY KEY (id),
    UNIQUE KEY uk_products_biz_id (business_id, id),
    KEY idx_products_category (business_id, category_id),
    CONSTRAINT fk_products_business FOREIGN KEY (business_id) REFERENCES businesses (id),
    CONSTRAINT fk_products_category FOREIGN KEY (business_id, category_id)
        REFERENCES categories (business_id, id),
    CONSTRAINT chk_products_active CHECK (active IN (0, 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. attributes

CREATE TABLE attributes (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    business_id INT UNSIGNED NOT NULL,
    name VARCHAR(50) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_attributes_biz_id (business_id, id),
    UNIQUE KEY uk_attributes_biz_name (business_id, name),
    CONSTRAINT fk_attributes_business FOREIGN KEY (business_id) REFERENCES businesses (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. attribute_values

CREATE TABLE attribute_values (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    business_id INT UNSIGNED NOT NULL,
    attribute_id INT UNSIGNED NOT NULL,
    value VARCHAR(50) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_av_biz_id (business_id, id),
    UNIQUE KEY uk_av_attr_value (attribute_id, value),
    CONSTRAINT fk_av_attribute FOREIGN KEY (business_id, attribute_id)
        REFERENCES attributes (business_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. variants

CREATE TABLE variants (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    business_id INT UNSIGNED NOT NULL,
    product_id INT UNSIGNED NOT NULL,
    code VARCHAR(50) NOT NULL,
    price DECIMAL(12,2) NOT NULL,
    cost DECIMAL(12,2) NOT NULL,
    stock INT NOT NULL DEFAULT 0,
    active TINYINT(1) NOT NULL DEFAULT 1,
    PRIMARY KEY (id),
    UNIQUE KEY uk_variants_biz_id (business_id, id),
    UNIQUE KEY uk_variants_biz_code (business_id, code),
    KEY idx_variants_product (business_id, product_id),
    CONSTRAINT fk_variants_product FOREIGN KEY (business_id, product_id)
        REFERENCES products (business_id, id),
    CONSTRAINT chk_variants_price CHECK (price >= 0),
    CONSTRAINT chk_variants_cost CHECK (cost >= 0),
    CONSTRAINT chk_variants_stock CHECK (stock >= 0),
    CONSTRAINT chk_variants_active CHECK (active IN (0, 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. variant_values

CREATE TABLE variant_values (
    business_id INT UNSIGNED NOT NULL,
    variant_id INT UNSIGNED NOT NULL,
    attribute_value_id INT UNSIGNED NOT NULL,
    PRIMARY KEY (variant_id, attribute_value_id),
    KEY idx_vv_av (business_id, attribute_value_id),
    CONSTRAINT fk_vv_variant FOREIGN KEY (business_id, variant_id)
        REFERENCES variants (business_id, id),
    CONSTRAINT fk_vv_av FOREIGN KEY (business_id, attribute_value_id)
        REFERENCES attribute_values (business_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. movements

CREATE TABLE movements (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    business_id INT UNSIGNED NOT NULL,
    user_id INT UNSIGNED NOT NULL,
    type ENUM('product_create', 'product_edit', 'stock_in', 'stock_out', 'sale', 'return') NOT NULL,
    reason VARCHAR(255) NULL,
    details JSON NULL,
    status ENUM('active', 'voided') NOT NULL DEFAULT 'active',
    movement_ref_id INT UNSIGNED NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    voided_at DATETIME NULL,
    voided_by INT UNSIGNED NULL,
    void_reason VARCHAR(255) NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_movements_biz_id (business_id, id),
    KEY idx_movements_biz_date (business_id, created_at),
    KEY idx_movements_biz_type (business_id, type),
    KEY idx_movements_biz_status (business_id, status),
    KEY idx_movements_ref (business_id, movement_ref_id),
    CONSTRAINT fk_movements_business FOREIGN KEY (business_id) REFERENCES businesses (id),
    CONSTRAINT fk_movements_user FOREIGN KEY (user_id) REFERENCES users (id),
    CONSTRAINT fk_movements_voided_by FOREIGN KEY (voided_by) REFERENCES users (id),
    CONSTRAINT fk_movements_ref FOREIGN KEY (business_id, movement_ref_id)
        REFERENCES movements (business_id, id),

    CONSTRAINT chk_movements_reason CHECK (
        type NOT IN ('product_edit', 'stock_out', 'return') OR reason IS NOT NULL
    ),

    CONSTRAINT chk_movements_return_ref CHECK (
        type <> 'return' OR movement_ref_id IS NOT NULL
    ),

    CONSTRAINT chk_movements_void CHECK (
        (status = 'active' AND voided_at IS NULL AND voided_by IS NULL AND void_reason IS NULL)
        OR
        (status = 'voided' AND voided_at IS NOT NULL AND voided_by IS NOT NULL AND void_reason IS NOT NULL)
    )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 11. movement_items

CREATE TABLE movement_items (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    business_id INT UNSIGNED NOT NULL,
    movement_id INT UNSIGNED NOT NULL,
    variant_id INT UNSIGNED NOT NULL,
    quantity INT UNSIGNED NOT NULL,
    unit_price DECIMAL(12,2) NULL,
    discount DECIMAL(12,2) NOT NULL DEFAULT 0,
    restock TINYINT(1) NOT NULL DEFAULT 1,
    is_backorder TINYINT(1) NOT NULL DEFAULT 0,
    is_delivered TINYINT(1) NOT NULL DEFAULT 0,
    delivered_at DATETIME NULL,
    delivered_by INT UNSIGNED NULL,
    PRIMARY KEY (id),
    KEY idx_mi_movement (business_id, movement_id),
    KEY idx_mi_variant (business_id, variant_id),
    KEY idx_mi_backorder (business_id, is_backorder, is_delivered, variant_id),
    CONSTRAINT fk_mi_movement FOREIGN KEY (business_id, movement_id)
        REFERENCES movements (business_id, id),
    CONSTRAINT fk_mi_variant FOREIGN KEY (business_id, variant_id)
        REFERENCES variants (business_id, id),
    CONSTRAINT fk_mi_delivered_by FOREIGN KEY (delivered_by) REFERENCES users (id),
    CONSTRAINT chk_mi_quantity CHECK (quantity > 0),
    CONSTRAINT chk_mi_price CHECK (unit_price IS NULL OR unit_price >= 0),
    CONSTRAINT chk_mi_discount CHECK (discount >= 0),
    CONSTRAINT chk_mi_restock CHECK (restock IN (0, 1)),
    CONSTRAINT chk_mi_backorder CHECK (is_backorder IN (0, 1)),
    CONSTRAINT chk_mi_delivery CHECK (
        (is_delivered = 1 AND delivered_at IS NOT NULL AND delivered_by IS NOT NULL)
        OR
        (is_delivered = 0 AND delivered_at IS NULL AND delivered_by IS NULL)
    )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 12. sales

CREATE TABLE sales (
    movement_id INT UNSIGNED NOT NULL,
    business_id INT UNSIGNED NOT NULL,
    total DECIMAL(12,2) NOT NULL,
    discount DECIMAL(12,2) NOT NULL DEFAULT 0,
    paid_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
    payment_status ENUM('pending', 'partial', 'paid') NOT NULL DEFAULT 'pending',
    delivery_status ENUM('delivered', 'pending', 'partial') NOT NULL DEFAULT 'delivered',
    delivered_at DATETIME NULL,
    delivered_by INT UNSIGNED NULL,
    customer_name VARCHAR(100) NULL,
    customer_phone VARCHAR(30) NULL,
    notes VARCHAR(255) NULL,
    PRIMARY KEY (movement_id),
    UNIQUE KEY uk_sales_biz_id (business_id, movement_id),
    KEY idx_sales_payment (business_id, payment_status),
    KEY idx_sales_delivery (business_id, delivery_status),
    CONSTRAINT fk_sales_movement FOREIGN KEY (business_id, movement_id)
        REFERENCES movements (business_id, id),
    CONSTRAINT fk_sales_delivered_by FOREIGN KEY (delivered_by) REFERENCES users (id),

    CONSTRAINT chk_sales_amounts CHECK (
        total >= 0 AND discount >= 0 AND paid_amount >= 0 AND paid_amount <= total
    ),

    CONSTRAINT chk_sales_payment_status CHECK (
        (payment_status = 'pending' AND paid_amount = 0)
        OR
        (payment_status = 'partial' AND paid_amount > 0 AND paid_amount < total)
        OR
        (payment_status = 'paid' AND paid_amount = total)
    ),

    CONSTRAINT chk_sales_delivery CHECK (
        (delivery_status = 'delivered' AND delivered_at IS NOT NULL AND delivered_by IS NOT NULL)
        OR
        (delivery_status IN ('pending', 'partial') AND delivered_at IS NULL AND delivered_by IS NULL)
    ),

    CONSTRAINT chk_sales_customer CHECK (
        (payment_status = 'paid' AND delivery_status = 'delivered')
        OR
        (customer_name IS NOT NULL AND customer_name <> '')
    )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 13. sale_payments

CREATE TABLE sale_payments (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    business_id INT UNSIGNED NOT NULL,
    sale_id INT UNSIGNED NOT NULL,
    amount DECIMAL(12,2) NOT NULL,
    payment_method ENUM('cash', 'debit', 'credit', 'transfer') NOT NULL,
    user_id INT UNSIGNED NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    status ENUM('active', 'voided') NOT NULL DEFAULT 'active',
    voided_at DATETIME NULL,
    voided_by INT UNSIGNED NULL,
    void_reason VARCHAR(255) NULL,
    PRIMARY KEY (id),
    KEY idx_sp_sale (business_id, sale_id),
    CONSTRAINT fk_sp_sale FOREIGN KEY (business_id, sale_id)
        REFERENCES sales (business_id, movement_id),
    CONSTRAINT fk_sp_user FOREIGN KEY (user_id) REFERENCES users (id),
    CONSTRAINT fk_sp_voided_by FOREIGN KEY (voided_by) REFERENCES users (id),

    CONSTRAINT chk_sp_amount CHECK (amount > 0),

    CONSTRAINT chk_sp_void CHECK (
        (status = 'active' AND voided_at IS NULL AND voided_by IS NULL AND void_reason IS NULL)
        OR
        (status = 'voided' AND voided_at IS NOT NULL AND voided_by IS NOT NULL AND void_reason IS NOT NULL)
    )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 14. purchases

CREATE TABLE purchases (
    movement_id INT UNSIGNED NOT NULL,
    business_id INT UNSIGNED NOT NULL,
    supplier_name VARCHAR(100) NULL,
    goods_total DECIMAL(12,2) NOT NULL,
    paid_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
    payment_status ENUM('pending', 'partial', 'paid') NOT NULL DEFAULT 'pending',
    PRIMARY KEY (movement_id),
    UNIQUE KEY uk_purchases_biz_id (business_id, movement_id),
    KEY idx_purchases_payment (business_id, payment_status),
    CONSTRAINT fk_purchases_movement FOREIGN KEY (business_id, movement_id)
        REFERENCES movements (business_id, id),

    CONSTRAINT chk_purchases_amounts CHECK (
        goods_total >= 0 AND paid_amount >= 0 AND paid_amount <= goods_total
    ),

    CONSTRAINT chk_purchases_payment_status CHECK (
        (payment_status = 'pending' AND paid_amount = 0)
        OR
        (payment_status = 'partial' AND paid_amount > 0 AND paid_amount < goods_total)
        OR
        (payment_status = 'paid' AND paid_amount = goods_total)
    )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 15. purchase_extra_costs

CREATE TABLE purchase_extra_costs (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    business_id INT UNSIGNED NOT NULL,
    purchase_id INT UNSIGNED NOT NULL,
    concept VARCHAR(100) NOT NULL,
    amount DECIMAL(12,2) NOT NULL,
    paid_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
    payment_status ENUM('pending', 'partial', 'paid') NOT NULL DEFAULT 'pending',
    PRIMARY KEY (id),
    UNIQUE KEY uk_pec_biz_purchase_id (business_id, purchase_id, id),
    KEY idx_pec_payment (business_id, payment_status),
    CONSTRAINT fk_pec_purchase FOREIGN KEY (business_id, purchase_id)
        REFERENCES purchases (business_id, movement_id),

    CONSTRAINT chk_pec_concept CHECK (concept <> ''),

    CONSTRAINT chk_pec_amounts CHECK (
        amount > 0 AND paid_amount >= 0 AND paid_amount <= amount
    ),

    CONSTRAINT chk_pec_payment_status CHECK (
        (payment_status = 'pending' AND paid_amount = 0)
        OR
        (payment_status = 'partial' AND paid_amount > 0 AND paid_amount < amount)
        OR
        (payment_status = 'paid' AND paid_amount = amount)
    )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 16. purchase_payments. extra_cost_id NULL = paga la mercaderia.

CREATE TABLE purchase_payments (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    business_id INT UNSIGNED NOT NULL,
    purchase_id INT UNSIGNED NOT NULL,
    extra_cost_id INT UNSIGNED NULL,
    amount DECIMAL(12,2) NOT NULL,
    payment_method ENUM('cash', 'debit', 'credit', 'transfer') NOT NULL,
    user_id INT UNSIGNED NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    status ENUM('active', 'voided') NOT NULL DEFAULT 'active',
    voided_at DATETIME NULL,
    voided_by INT UNSIGNED NULL,
    void_reason VARCHAR(255) NULL,
    PRIMARY KEY (id),
    KEY idx_pp_purchase (business_id, purchase_id, extra_cost_id),
    CONSTRAINT fk_pp_purchase FOREIGN KEY (business_id, purchase_id)
        REFERENCES purchases (business_id, movement_id),
    -- Incluye purchase_id: un pago no puede apuntar al adicional de otra compra.
    CONSTRAINT fk_pp_extra_cost FOREIGN KEY (business_id, purchase_id, extra_cost_id)
        REFERENCES purchase_extra_costs (business_id, purchase_id, id),
    CONSTRAINT fk_pp_user FOREIGN KEY (user_id) REFERENCES users (id),
    CONSTRAINT fk_pp_voided_by FOREIGN KEY (voided_by) REFERENCES users (id),

    CONSTRAINT chk_pp_amount CHECK (amount > 0),

    CONSTRAINT chk_pp_void CHECK (
        (status = 'active' AND voided_at IS NULL AND voided_by IS NULL AND void_reason IS NULL)
        OR
        (status = 'voided' AND voided_at IS NOT NULL AND voided_by IS NOT NULL AND void_reason IS NOT NULL)
    )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 17. business_settings. Sin fila, la API usa 0 y 0 (apagado).

CREATE TABLE business_settings (
    business_id INT UNSIGNED NOT NULL,
    low_stock_threshold SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    suggested_markup SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    PRIMARY KEY (business_id),
    CONSTRAINT fk_bs_business FOREIGN KEY (business_id) REFERENCES businesses (id),
    CONSTRAINT chk_bs_markup CHECK (suggested_markup <= 999)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 18. push_subscriptions. Una por navegador y negocio; endpoint_hash = SHA-256 del endpoint.

CREATE TABLE push_subscriptions (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    business_id INT UNSIGNED NOT NULL,
    user_id INT UNSIGNED NOT NULL,
    endpoint TEXT NOT NULL,
    endpoint_hash CHAR(64) NOT NULL,
    p256dh VARCHAR(255) NOT NULL,
    auth VARCHAR(255) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_push_biz_endpoint (business_id, endpoint_hash),
    KEY idx_push_business (business_id),
    CONSTRAINT fk_push_member FOREIGN KEY (user_id, business_id)
        REFERENCES user_businesses (user_id, business_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 19. push_log. Un resumen diario por negocio, tipo y dia.

CREATE TABLE push_log (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    business_id INT UNSIGNED NOT NULL,
    kind ENUM('daily_sales', 'daily_debts') NOT NULL,
    log_date DATE NOT NULL,
    sent_count SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_push_log_day (business_id, kind, log_date),
    CONSTRAINT fk_push_log_business FOREIGN KEY (business_id) REFERENCES businesses (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Validaciones a cargo de la API (la base no puede garantizarlas):
-- * El business_id siempre sale del JWT, nunca del body ni de la URL.
-- * El usuario que opera debe tener acceso al negocio (user_businesses) y estar activo.
-- * sales.movement_id debe apuntar a un movimiento de type = 'sale'.
-- * sales.paid_amount = suma de los sale_payments activos; se recalcula en la misma
--   transaccion que cada cobro o anulacion, bloqueando la venta (SELECT ... FOR UPDATE).
-- * variants.stock se actualiza en la misma transaccion que el movimiento que lo afecta.
-- * Anular una venta anula sus pagos activos y revierte el stock.
-- * Recuperar un movimiento de la papelera recalcula el stock.