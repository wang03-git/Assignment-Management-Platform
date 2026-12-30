CREATE TABLE finance (
    id VARCHAR NOT NULL,
    user_id VARCHAR NOT NULL,
    created_at VARCHAR,
    updated_at VARCHAR,
    title VARCHAR,
    description VARCHAR,
    category_id VARCHAR,
    tags JSON,
    deleted_at VARCHAR,
    entry_date VARCHAR,
    kind VARCHAR,
    links JSON,
    group_name VARCHAR,
    amount_cents INTEGER,
    PRIMARY KEY (id)
);

CREATE INDEX ix_finance_owner ON finance (user_id, deleted_at, created_at);

CREATE TABLE health_logs (
    id VARCHAR NOT NULL,
    user_id VARCHAR NOT NULL,
    created_at VARCHAR,
    updated_at VARCHAR,
    title VARCHAR,
    description VARCHAR,
    category_id VARCHAR,
    tags JSON,
    deleted_at VARCHAR,
    entry_date VARCHAR,
    kind VARCHAR,
    links JSON,
    group_name VARCHAR,
    metric FLOAT,
    unit VARCHAR,
    PRIMARY KEY (id)
);

CREATE INDEX ix_health_logs_owner ON health_logs (user_id, deleted_at, created_at);

CREATE TABLE kb (
    id VARCHAR NOT NULL,
    user_id VARCHAR NOT NULL,
    created_at VARCHAR,
    updated_at VARCHAR,
    title VARCHAR,
    description VARCHAR,
    category_id VARCHAR,
    tags JSON,
    deleted_at VARCHAR,
    entry_date VARCHAR,
    kind VARCHAR,
    links JSON,
    group_name VARCHAR,
    url VARCHAR,
    PRIMARY KEY (id)
);

CREATE INDEX ix_kb_owner ON kb (user_id, deleted_at, created_at);

CREATE TABLE learning (
    id VARCHAR NOT NULL,
    user_id VARCHAR NOT NULL,
    created_at VARCHAR,
    updated_at VARCHAR,
    title VARCHAR,
    description VARCHAR,
    category_id VARCHAR,
    tags JSON,
    deleted_at VARCHAR,
    entry_date VARCHAR,
    kind VARCHAR,
    links JSON,
    group_name VARCHAR,
    minutes INTEGER,
    target INTEGER,
    PRIMARY KEY (id)
);

CREATE INDEX ix_learning_owner ON learning (user_id, deleted_at, created_at);

CREATE TABLE life (
    id VARCHAR NOT NULL,
    user_id VARCHAR NOT NULL,
    created_at VARCHAR,
    updated_at VARCHAR,
    title VARCHAR,
    description VARCHAR,
    category_id VARCHAR,
    tags JSON,
    deleted_at VARCHAR,
    entry_date VARCHAR,
    kind VARCHAR,
    links JSON,
    group_name VARCHAR,
    items JSON,
    mood INTEGER,
    PRIMARY KEY (id)
);

CREATE INDEX ix_life_owner ON life (user_id, deleted_at, created_at);

CREATE TABLE projects (
    id VARCHAR NOT NULL,
    user_id VARCHAR NOT NULL,
    created_at VARCHAR,
    updated_at VARCHAR,
    title VARCHAR,
    description VARCHAR,
    category_id VARCHAR,
    tags JSON,
    deleted_at VARCHAR,
    entry_date VARCHAR,
    kind VARCHAR,
    links JSON,
    group_name VARCHAR,
    end_date VARCHAR,
    milestones JSON,
    PRIMARY KEY (id)
);

CREATE INDEX ix_projects_owner ON projects (user_id, deleted_at, created_at);

CREATE TABLE reviews (
    id VARCHAR NOT NULL,
    user_id VARCHAR NOT NULL,
    created_at VARCHAR,
    updated_at VARCHAR,
    title VARCHAR,
    description VARCHAR,
    category_id VARCHAR,
    tags JSON,
    deleted_at VARCHAR,
    entry_date VARCHAR,
    kind VARCHAR,
    links JSON,
    group_name VARCHAR,
    PRIMARY KEY (id)
);

CREATE INDEX ix_reviews_owner ON reviews (user_id, deleted_at, created_at);
